import { describe, expect, it } from 'vitest';
import { capsuleIntersectsAABB, resolveCapsuleAABBs, type AABB } from '../src/core/Physics';
import {
  computeEffectiveSpeed,
  PLAYER_BASE_SPEED,
  simulateJumpArc,
  stepHorizontalVelocity,
} from '../src/entities/PlayerController';

describe('Player carry-weight speed math & jump tuning (Phase 5)', () => {
  it('returns full base speed (6.0 m/s) when carrying nothing', () => {
    expect(PLAYER_BASE_SPEED).toBe(6.0);
    expect(computeEffectiveSpeed(PLAYER_BASE_SPEED, 0, 0, 0)).toBeCloseTo(PLAYER_BASE_SPEED);
  });

  it('hits tuned 1.8m peak, ~0.58s air time (held), and ~1.0m tap hop', () => {
    const held = simulateJumpArc(true, 1 / 60);
    expect(held.peakHeight).toBeGreaterThanOrEqual(1.7);
    expect(held.peakHeight).toBeLessThanOrEqual(1.9);
    expect(held.airTime).toBeGreaterThanOrEqual(0.53);
    expect(held.airTime).toBeLessThanOrEqual(0.63);

    const tap = simulateJumpArc(false, 1 / 60);
    expect(tap.peakHeight).toBeGreaterThanOrEqual(0.85);
    expect(tap.peakHeight).toBeLessThanOrEqual(1.15);
  });

  it('accelerates to full speed within ~0.12s and stops within ~0.08s with zero ice slide', () => {
    let vx = 0;
    let vz = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 8; i++) {
      [vx, vz] = stepHorizontalVelocity(vx, vz, PLAYER_BASE_SPEED, 0, PLAYER_BASE_SPEED, true, true, dt);
    }
    expect(vx).toBeCloseTo(PLAYER_BASE_SPEED, 4);

    for (let i = 0; i < 5; i++) {
      [vx, vz] = stepHorizontalVelocity(vx, vz, 0, 0, PLAYER_BASE_SPEED, false, true, dt);
    }
    expect(vx).toBe(0);
    expect(vz).toBe(0);
  });

  it('clamps carry slowdown at 0.45x floor for very heavy loot', () => {
    const speed = computeEffectiveSpeed(10, 0, 0.9, 0);
    expect(speed).toBeCloseTo(4.5);
  });

  it('applies carry upgrade and pet speed bonus accurately', () => {
    // 10 * (1 + 0.20) * (1 - 0.6 * (1 - 0.5)) = 12 * 0.7 = 8.4
    const speed = computeEffectiveSpeed(10, 0.2, 0.6, 0.5);
    expect(speed).toBeCloseTo(8.4);
  });
});

describe('Capsule-AABB physics resolution', () => {
  const floor: AABB = { minX: -10, minY: -1, minZ: -10, maxX: 10, maxY: 0, maxZ: 10 };
  const wall: AABB = { minX: 2, minY: 0, minZ: -5, maxX: 4, maxY: 3, maxZ: 5 };
  const disabledWall: AABB = { minX: -4, minY: 0, minZ: -5, maxX: -2, maxY: 3, maxZ: 5, enabled: false };
  const stepBlock: AABB = { minX: -1, minY: 0, minZ: 3, maxX: 1, maxY: 0.24, maxZ: 5 };

  it('grounds capsule on floor and slides outside active wall', () => {
    const res = resolveCapsuleAABBs(
      { x: 1.85, y: -0.05, z: 0, radius: 0.42, height: 1.85 },
      -2,
      [floor, wall]
    );
    expect(res.grounded).toBe(true);
    expect(res.y).toBe(0);
    expect(res.hitWall).toBe(true);
    expect(res.x).toBeCloseTo(2 - 0.42, 4);
  });

  it('ignores disabled build colliders', () => {
    const res = resolveCapsuleAABBs(
      { x: -3.0, y: 0, z: 0, radius: 0.42, height: 1.85 },
      0,
      [floor, disabledWall]
    );
    expect(res.hitWall).toBe(false);
    expect(res.x).toBe(-3.0);
  });

  it('steps smoothly onto low stair treads', () => {
    const res = resolveCapsuleAABBs(
      { x: 0, y: 0, z: 3.1, radius: 0.42, height: 1.85 },
      0,
      [floor, stepBlock]
    );
    expect(res.grounded).toBe(true);
    expect(res.y).toBeCloseTo(0.24);
  });

  it('steps onto 0.375m crumble tiles without needing a jump', () => {
    const tile: AABB = { minX: -1.2, minY: 0.125, minZ: 7.1, maxX: 1.2, maxY: 0.375, maxZ: 8.9 };
    const res = resolveCapsuleAABBs({ x: 0, y: 0, z: 9.2, radius: 0.42, height: 1.85 }, 0, [floor, tile]);
    expect(res.grounded).toBe(true);
    expect(res.y).toBeCloseTo(0.375);
  });

  it('lands on a ledge when a fast fall overshoots its top in one tick', () => {
    const ledge: AABB = { minX: 0, minY: 0, minZ: -2, maxX: 4, maxY: 2, maxZ: 2 };
    // Feet were above the ledge last tick, now 0.5m inside it, near the edge
    const res = resolveCapsuleAABBs(
      { x: 0.2, y: 1.5, z: 0, radius: 0.42, height: 1.85 },
      -30,
      [floor, ledge],
      undefined,
      { prevY: 2.0 }
    );
    expect(res.hitWall).toBe(false);
    expect(res.grounded).toBe(true);
    expect(res.y).toBe(2);
    expect(res.x).toBeCloseTo(0.2);
  });

  it('snaps down onto the next stair when walking off a step', () => {
    const lower: AABB = { minX: -2, minY: -1, minZ: -2, maxX: 2, maxY: 0.25, maxZ: 2 };
    const floating = resolveCapsuleAABBs({ x: 0, y: 0.49, z: 0, radius: 0.42, height: 1.85 }, -0.5, [lower]);
    expect(floating.grounded).toBe(false);
    const snapped = resolveCapsuleAABBs({ x: 0, y: 0.49, z: 0, radius: 0.42, height: 1.85 }, -0.5, [lower], undefined, {
      snapDown: 0.3,
    });
    expect(snapped.grounded).toBe(true);
    expect(snapped.y).toBeCloseTo(0.25);
  });

  it('detects laser AABB overlap with capsule', () => {
    const laser: AABB = { minX: -5, minY: 0.9, minZ: -0.2, maxX: 5, maxY: 1.2, maxZ: 0.2 };
    expect(capsuleIntersectsAABB({ x: 0, y: 0, z: 0, radius: 0.42, height: 1.85 }, laser)).toBe(true);
    expect(capsuleIntersectsAABB({ x: 0, y: 1.5, z: 0, radius: 0.42, height: 1.85 }, laser)).toBe(false);
  });
});
