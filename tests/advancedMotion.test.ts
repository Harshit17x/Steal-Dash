import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { AABB } from '../src/core/Physics';
import { RigidWorld } from '../src/advanced/physics/RigidWorld';
import { SpringSway } from '../src/advanced/anim/SpringSway';
import { RelicToss } from '../src/advanced/props/RelicToss';

const DT = 1 / 60;
const floor: AABB = { minX: -20, maxX: 20, minY: -1, maxY: 0, minZ: -20, maxZ: 20 };
const ledge: AABB = { minX: 4, maxX: 10, minY: 0, maxY: 2, minZ: -3, maxZ: 3 };

describe('SpringSway', () => {
  it('lags behind when accelerating forward, then settles upright', () => {
    const s = new SpringSway();
    s.update(DT, 0, 0, 0, 0);
    let minPitch = 0;
    // yaw 0 → local +Z is world +Z; accelerate to 8 m/s over 0.2 s.
    for (let i = 1; i <= 12; i++) {
      s.update(DT, 0, 0, (8 * i) / 12, 0);
      minPitch = Math.min(minPitch, s.pitch);
    }
    expect(minPitch).toBeLessThan(-0.05); // top tipped backward
    for (let i = 0; i < 180; i++) s.update(DT, 0, 0, 8, 0);
    expect(Math.abs(s.pitch)).toBeLessThan(0.01);
    expect(Math.abs(s.roll)).toBeLessThan(0.01);
  });

  it('rotates acceleration into the character frame (sideways = roll)', () => {
    const s = new SpringSway();
    const yaw = Math.PI / 2; // facing world +X → local +Z is world +X
    s.update(DT, 0, 0, 0, yaw);
    for (let i = 1; i <= 10; i++) s.update(DT, (6 * i) / 10, 0, 0, yaw);
    expect(s.pitch).toBeLessThan(-0.03);
    expect(Math.abs(s.roll)).toBeLessThan(Math.abs(s.pitch) * 0.2);
  });

  it('ignores teleports (clamped) and stays within maxAngle', () => {
    const s = new SpringSway({ maxAngle: 0.4 });
    s.update(DT, 0, 0, 0, 0);
    s.update(DT, 500, 0, -500, 0);
    for (let i = 0; i < 30; i++) {
      s.update(DT, 500, 0, -500, 0);
      expect(Math.abs(s.pitch)).toBeLessThanOrEqual(0.4);
      expect(Math.abs(s.roll)).toBeLessThanOrEqual(0.4);
    }
  });

  it('nods on a hard landing', () => {
    const s = new SpringSway();
    s.update(DT, 0, -15, 0, 0);
    s.update(DT, 0, 0, 0, 0);
    let maxPitch = 0;
    for (let i = 0; i < 20; i++) {
      s.update(DT, 0, 0, 0, 0);
      maxPitch = Math.max(maxPitch, s.pitch);
    }
    expect(maxPitch).toBeGreaterThan(0.03);
  });
});

describe('RelicToss', () => {
  const mat = new THREE.MeshBasicMaterial();
  const geo = new THREE.BoxGeometry(0.4, 0.6, 0.4);

  function sim(w: RigidWorld, t: RelicToss, seconds: number): void {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      w.update(DT);
      t.update(DT);
    }
  }

  it('throws the relic along the knockback direction and lands it on the floor', () => {
    const w = new RigidWorld();
    w.setColliders([floor]);
    const t = new RelicToss(w);
    const target = new THREE.Vector3(0, 0.5, 0);
    t.toss(target, () => true, geo, mat, 1, 0, 8, { x: 0, y: 0, z: 0 });
    sim(w, t, 3);
    expect(target.x).toBeGreaterThan(0.6);
    expect(target.y).toBeCloseTo(0.15, 1); // feet + 0.15 convention
    expect(t.activeCount).toBe(1);
  });

  it('lands on raised floors (no hard-coded 0.5 height)', () => {
    const w = new RigidWorld();
    w.setColliders([floor, ledge]);
    const t = new RelicToss(w);
    const target = new THREE.Vector3();
    t.toss(target, () => true, geo, mat, 0, 1, 8, { x: 7, y: 2, z: 0 });
    sim(w, t, 3);
    expect(target.y).toBeCloseTo(2.15, 1);
  });

  it('releases the body and mesh once the drop is picked up', () => {
    const w = new RigidWorld();
    w.setColliders([floor]);
    const t = new RelicToss(w);
    let alive = true;
    t.toss(new THREE.Vector3(), () => alive, geo, mat, 0, 1, 8, { x: 0, y: 0, z: 0 });
    sim(w, t, 0.5);
    expect(w.aliveCount()).toBe(1);
    alive = false;
    sim(w, t, DT);
    expect(t.activeCount).toBe(0);
    expect(w.aliveCount()).toBe(0);
  });

  it('restores the drop point if the relic falls out of the world', () => {
    const w = new RigidWorld();
    w.setColliders([]); // no floor
    w.killY = -5;
    const t = new RelicToss(w);
    const target = new THREE.Vector3(3, 1, 4);
    t.toss(target, () => true, geo, mat, 1, 0, 8, { x: 3, y: 0.85, z: 4 });
    sim(w, t, 2);
    expect(target.toArray()).toEqual([3, 1, 4]);
    expect(t.activeCount).toBe(0);
  });
});
