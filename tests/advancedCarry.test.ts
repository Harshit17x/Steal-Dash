import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GameStore } from '../src/state/GameStore';
import type { HeldLoot } from '../src/core/EventBus';
import { CarryStackVisual, getCarryCapacity } from '../src/advanced/carry/CarryStack';

const loot = (id: string, weight = 0.2): HeldLoot =>
  ({ relicId: id, name: id, mutation: "normal", rarity: 'rare', meshName: `relic_${id}`, weight, effectiveCashPerSec: 1 }) as unknown as HeldLoot;

describe('Multi-carry stack (C5)', () => {
  it('capacity grows with the carry pads (max 3)', () => {
    expect(getCarryCapacity([])).toBe(1);
    expect(getCarryCapacity(['pad_carry1'])).toBe(2);
    expect(getCarryCapacity(['pad_carry1', 'pad_carry2'])).toBe(3);
  });

  it('stacks steals up to capacity, delivers top-first, and sums weight', () => {
    const s = new GameStore();
    expect(s.canCarryMore()).toBe(true);
    s.takeHeld(loot('a'));
    expect(s.canCarryMore()).toBe(false); // capacity 1: classic behaviour
    s.carryCapacity = 3;
    s.takeHeld(loot('b'));
    s.takeHeld(loot('c', 0.3));
    expect(s.canCarryMore()).toBe(false);
    expect(s.heldLoot?.name).toBe('c');
    expect(s.carryStack.map((l) => l.name)).toEqual(['a', 'b']);
    expect(s.carryWeight()).toBeCloseTo(0.7);
    s.popHeld();
    expect(s.heldLoot?.name).toBe('b');
    expect(s.canCarryMore()).toBe(true);
    expect(s.takeStack().map((l) => l.name)).toEqual(['a']);
    expect(s.carryStack).toEqual([]);
    s.popHeld();
    expect(s.heldLoot).toBeNull();
  });

  it('draws stacked relics above the head, lagging behind when the player accelerates', () => {
    const geo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
    const vis = new CarryStackVisual(() => geo, new THREE.MeshBasicMaterial());
    const pos = new THREE.Vector3(0, 0, 0);
    const still = new THREE.Vector3();
    const stack = [loot('a'), loot('b')];
    vis.update(1 / 60, stack, pos, still, 0, false);
    const meshes = vis.group.children as THREE.Mesh[];
    expect(meshes.filter((m) => m.visible)).toHaveLength(2);
    expect(meshes[1]!.position.y).toBeGreaterThan(meshes[0]!.position.y);
    // Sprint forward (−Z at yaw 0): the tower should trail backwards (+Z).
    const run = new THREE.Vector3(0, 0, 0);
    let maxBack = 0;
    for (let i = 0; i < 30; i++) {
      run.z = -Math.min(7, i * 0.6);
      vis.update(1 / 60, stack, pos, run, 0, false);
      maxBack = Math.max(maxBack, meshes[1]!.position.z - pos.z);
    }
    expect(Math.abs(maxBack)).toBeGreaterThan(0.02);
    vis.update(1 / 60, [], pos, still, 0, false);
    expect(meshes.every((m) => !m.visible)).toBe(true);
  });
});
