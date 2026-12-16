import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { AABB } from '../src/core/Physics';
import { NavGrid } from '../src/advanced/guide/NavGrid';
import { GuideArrows } from '../src/advanced/guide/GuideArrows';
import { EventBus } from '../src/core/EventBus';
import { GameStore } from '../src/state/GameStore';
import { PlayerController } from '../src/entities/PlayerController';
import { WardenAI } from '../src/entities/WardenAI';

const box = (minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): AABB => ({
  minX, minY, minZ, maxX, maxY, maxZ,
});

// Two islands joined by a 3 m bridge over a void; a wall on island A.
const islandA = box(-20, -1, -10, 0, 0, 10);
const islandB = box(10, -1, -10, 30, 0, 10);
const bridge = box(0, -0.6, 6, 10, 0, 9);
const wall = box(-8, 0, -10, -6, 4, 4);

function pathLength(pts: { x: number; z: number }[]): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z);
  return d;
}

describe('NavGrid', () => {
  it('marks floors walkable, walls and voids blocked', () => {
    const g = new NavGrid([islandA, islandB, bridge, wall]);
    expect(g.isWalkable(-15, 0)).toBe(true);
    expect(g.heightAt(-7, 0)).toBeCloseTo(4); // wall top: standable but unreachable (climb > maxClimb)
    expect(g.isWalkable(5, 0)).toBe(false); // void
    expect(g.isWalkable(5, 7.5)).toBe(true); // bridge
    expect(g.heightAt(-15, 0)).toBeCloseTo(0);
  });

  it('routes across the bridge instead of straight over the void', () => {
    const g = new NavGrid([islandA, islandB, bridge]);
    const res = g.findPath(-5, 0, 0, 20, 0, 0);
    expect(res.reached).toBe(true);
    for (const p of res.points) expect(g.isWalkable(p.x, p.z)).toBe(true);
    // Must pass through the bridge band.
    expect(res.points.some((p) => p.x > 0 && p.x < 10 && p.z > 5.5 && p.z < 9.5)).toBe(true);
    expect(pathLength(res.points)).toBeGreaterThan(25);
  });

  it('goes around walls', () => {
    const g = new NavGrid([islandA, wall]);
    const res = g.findPath(-15, 0, -5, -1, 0, -5);
    expect(res.reached).toBe(true);
    expect(Math.max(...res.points.map((p) => p.z))).toBeGreaterThan(4); // around the wall's open end
  });

  it('does not route over low fences (no jumps)', () => {
    const fence = box(-11, 0, -10, -10, 1.0, 10); // full-width fence, 1 m tall
    const g = new NavGrid([islandA, fence]);
    const res = g.findPath(-15, 0, 0, -5, 0, 0);
    expect(res.reached).toBe(false);
  });

  it('walks under arches (keeps the lowest surface with head clearance)', () => {
    const arch = box(-14, 3, -2, -12, 4, 2);
    const g = new NavGrid([islandA, arch]);
    expect(g.heightAt(-13, 0)).toBeCloseTo(0);
  });

  it('falls back to the closest reachable point when the goal is cut off', () => {
    const g = new NavGrid([islandA, islandB]); // no bridge
    const res = g.findPath(-5, 0, 0, 20, 0, 0);
    expect(res.reached).toBe(false);
    const last = res.points[res.points.length - 1]!;
    expect(last.x).toBeGreaterThan(-1.5); // walked to the near edge of island A
  });

  it('steers around hazard circles when there is room', () => {
    const g = new NavGrid([islandA], { avoid: [{ x: -10, z: 0, r: 3 }] });
    const res = g.findPath(-18, 0, 0, -2, 0, 0);
    expect(res.reached).toBe(true);
    for (const p of res.points) expect(Math.hypot(p.x + 10, p.z)).toBeGreaterThan(2.5);
  });
});

describe('GuideArrows', () => {
  it('lays chevrons along the path and hides near the target', () => {
    const g = new NavGrid([islandA, islandB, bridge]);
    const guide = new GuideArrows(g);
    const from = new THREE.Vector3(-5, 0, 0);
    guide.update(1 / 60, from, { position: new THREE.Vector3(20, 0, 0) });
    expect(guide.arrowCount).toBeGreaterThan(8);
    expect(guide.lastReached).toBe(true);
    guide.update(1 / 60, from, { position: new THREE.Vector3(-4, 0, 1) });
    expect(guide.arrowCount).toBe(0);
    guide.update(1 / 60, from, null);
    expect(guide.arrowCount).toBe(0);
  });
});

describe('Warden territory', () => {
  const safeZone: AABB = box(-45, -2, -12, 45, 16, 58);
  const z3: AABB = box(-30, -2, -74, 30, 32, -30);

  function setup() {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const player = new PlayerController(store, bus);
    const warden = new WardenAI(store, bus);
    warden.init(new Map(), [new THREE.Vector3(-28, 0, -40), new THREE.Vector3(-26, 0, -40)], new THREE.MeshStandardMaterial());
    return { player, warden };
  }

  it('ignores players in Zone 2 even when they are south of the old z-line', () => {
    const { player, warden } = setup();
    player.position.set(-40, 0, -40); // Zone 2 land, 12 m from the Warden, z <= -27.5
    for (let i = 0; i < 30; i++) warden.update(1 / 60, player, safeZone, null, false, z3);
    expect(warden.getState()).toBe('PATROL');
  });

  it('blocks vision through a pillar and detours around it on an external alert', () => {
    const { player, warden } = setup();
    const pillar = box(-30, 0, -45, -25, 6, -43);
    warden.setNavigation(new NavGrid([box(-30, -1, -74, 30, 0, -30), pillar]));
    player.position.set(-27, 0, -49);
    warden.update(1 / 60, player, safeZone, null, false, z3);
    expect(warden.getState()).toBe('PATROL');
    warden.triggerExternalAlert();
    let caught = false;
    for (let i = 0; i < 240 && !caught; i++) {
      caught = warden.update(1 / 60, player, safeZone, null, false, z3);
      const { x, z } = warden.position;
      expect(x < -25 && z < -43 && z > -45).toBe(false);
    }
    expect(caught).toBe(true);
  });

  it('still alerts on players inside Zone 3', () => {
    const { player, warden } = setup();
    player.position.set(-27, 0, -46);
    let alerted = false;
    for (let i = 0; i < 60 && !alerted; i++) {
      warden.update(1 / 60, player, safeZone, null, false, z3);
      alerted = warden.getState() === 'ALERT' || warden.getState() === 'CHASE';
    }
    expect(alerted).toBe(true);
  });

  it('loses a runner who breaks contact instead of following through a solid wall', () => {
    const { player, warden } = setup();
    const wall = box(-30, 0, -50, 30, 8, -48);
    warden.setNavigation(new NavGrid([box(-30, -1, -74, 30, 0, -30), wall]));
    player.position.set(-27, 0, -46);
    for (let i = 0; i < 60; i++) warden.update(1 / 60, player, safeZone, null, false, z3);
    expect(warden.getState()).toBe('CHASE');
    player.position.set(-27, 0, -52);
    for (let i = 0; i < 180; i++) {
      expect(warden.update(1 / 60, player, safeZone, null, false, z3)).toBe(false);
    }
    expect(['RETURN', 'PATROL']).toContain(warden.getState());
  });

  it('gives up the chase once the player leaves its zone', () => {
    const { player, warden } = setup();
    player.position.set(-27, 0, -46);
    for (let i = 0; i < 60; i++) warden.update(1 / 60, player, safeZone, null, false, z3);
    expect(warden.getState()).toBe('CHASE');
    player.position.set(-50, 0, -40); // fled into Zone 2
    warden.update(1 / 60, player, safeZone, null, false, z3);
    expect(warden.getState()).toBe('RETURN');
  });
});
