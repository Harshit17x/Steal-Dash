import { describe, expect, it } from 'vitest';
import type { AABB } from '../src/core/Physics';
import { RigidWorld } from '../src/advanced/physics/RigidWorld';
import { findFreeFloorSpots, findFloors } from '../src/advanced/props/placement';
import { applyDeadzone } from '../src/advanced/input/GamepadInput';

const floor: AABB = { minX: -20, maxX: 20, minY: -1, maxY: 0, minZ: -20, maxZ: 20 };
const wall: AABB = { minX: 5, maxX: 6, minY: 0, maxY: 3, minZ: -20, maxZ: 20 };

function run(world: RigidWorld, seconds: number): void {
  const steps = Math.round(seconds / world.substep);
  for (let i = 0; i < steps; i++) world.step(world.substep);
}

describe('RigidWorld', () => {
  it('drops a ball onto the floor and lets it come to rest', () => {
    const w = new RigidWorld();
    w.setColliders([floor]);
    const b = w.add(0, 3, 0, { kind: 'ball', radius: 0.4, restitution: 0.6 });
    run(w, 4);
    expect(b.y).toBeCloseTo(0.4, 1);
    expect(b.sleeping).toBe(true);
  });

  it('bounces with restitution (ball rebounds, crate does not)', () => {
    const w = new RigidWorld();
    w.setColliders([floor]);
    const ball = w.add(-3, 4, 0, { kind: 'ball', radius: 0.4, restitution: 0.75 });
    const crate = w.add(3, 4, 0, { kind: 'box', radius: 0.4, restitution: 0.05 });
    let ballPeakAfterBounce = 0;
    let crateMaxUpVel = 0;
    let ballBounced = false;
    for (let i = 0; i < 240; i++) {
      w.step(w.substep);
      if (ball.vy > 0) ballBounced = true;
      if (ballBounced) ballPeakAfterBounce = Math.max(ballPeakAfterBounce, ball.y);
      crateMaxUpVel = Math.max(crateMaxUpVel, crate.vy);
    }
    expect(ballPeakAfterBounce).toBeGreaterThan(1.5);
    expect(crateMaxUpVel).toBeLessThan(1.5);
  });

  it('stops at walls instead of tunnelling through', () => {
    const w = new RigidWorld();
    w.setColliders([floor, wall]);
    const b = w.add(0, 0.4, 0, { kind: 'ball', radius: 0.4 });
    b.vx = 25;
    run(w, 2);
    expect(b.x).toBeLessThan(5);
  });

  it('player capsule kicks a resting ball forward', () => {
    const w = new RigidWorld();
    w.setColliders([floor]);
    const b = w.add(0, 0.4, 0, { kind: 'ball', radius: 0.4, sleeping: true });
    const p = { x: -0.7, y: 0, z: 0, vx: 6, vy: 0, vz: 0, radius: 0.42, height: 1.8 };
    w.pushers.push(p);
    w.step(w.substep);
    expect(b.sleeping).toBe(false);
    expect(b.vx).toBeGreaterThan(6);
  });

  it('bodies separate when overlapping', () => {
    const w = new RigidWorld();
    w.setColliders([floor]);
    const a = w.add(0, 0.4, 0, { kind: 'box', radius: 0.4 });
    const b = w.add(0.3, 0.4, 0, { kind: 'box', radius: 0.4 });
    run(w, 0.5);
    expect(Math.abs(b.x - a.x)).toBeGreaterThan(0.75);
  });

  it('removes debris after its ttl and recycles the slot', () => {
    const w = new RigidWorld();
    w.setColliders([floor]);
    const d = w.add(0, 1, 0, { kind: 'debris', radius: 0.05, ttl: 0.5 });
    run(w, 0.6);
    expect(d.alive).toBe(false);
    const again = w.add(0, 1, 0, { kind: 'debris', radius: 0.05, ttl: 1 });
    expect(w.bodies.length).toBe(1);
    expect(again.alive).toBe(true);
  });

  it('ignores disabled colliders (crumbled tiles)', () => {
    const w = new RigidWorld();
    const tile: AABB = { minX: -1, maxX: 1, minY: 2, maxY: 2.4, minZ: -1, maxZ: 1, enabled: false };
    w.setColliders([floor, tile]);
    const b = w.add(0, 3, 0, { kind: 'box', radius: 0.3 });
    run(w, 2);
    expect(b.y).toBeLessThan(1);
  });

  it('is deterministic', () => {
    const sim = () => {
      const w = new RigidWorld();
      w.setColliders([floor, wall]);
      const b = w.add(0, 2, 0, { kind: 'ball', radius: 0.4, restitution: 0.7 });
      b.vx = 9;
      b.vz = 3;
      run(w, 3);
      return [b.x, b.y, b.z];
    };
    expect(sim()).toEqual(sim());
  });
});

describe('prop placement', () => {
  it('finds floors and keeps spots clear of walls, avoid points and each other', () => {
    const colliders = [floor, wall];
    expect(findFloors(colliders)).toEqual([floor]);
    const spots = findFreeFloorSpots(colliders, [{ x: -10, z: -10, r: 4 }], { count: 25, spacing: 2 });
    expect(spots.length).toBeGreaterThan(15);
    for (const s of spots) {
      expect(s.y).toBe(0);
      expect(s.x < 5 - 1.1 || s.x > 6 + 1.1).toBe(true);
      expect((s.x + 10) ** 2 + (s.z + 10) ** 2).toBeGreaterThanOrEqual(16);
    }
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        const d = Math.hypot(spots[i]!.x - spots[j]!.x, spots[i]!.z - spots[j]!.z);
        expect(d).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe('gamepad deadzone', () => {
  it('zeroes small input and rescales the rest to 0..1', () => {
    expect(applyDeadzone(0.1, 0.05)).toEqual([0, 0]);
    const [x, y] = applyDeadzone(1, 0);
    expect(x).toBeCloseTo(1);
    expect(y).toBeCloseTo(0);
    const [hx] = applyDeadzone(0.59, 0);
    expect(hx).toBeGreaterThan(0.45);
    expect(hx).toBeLessThan(0.55);
  });
});
