import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { AABB } from '../src/core/Physics';
import { NavGrid } from '../src/advanced/guide/NavGrid';
import { EventBus } from '../src/core/EventBus';
import {
  GuardSystem,
  GUARD_TIERS,
  computePosts,
  type GuardPlayerView,
  type GuardSlot,
  type GuardTier,
} from '../src/advanced/guards/GuardSystem';
import { GuardVisuals, buildGuardGeometry } from '../src/advanced/guards/GuardVisuals';

const box = (minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): AABB => ({
  minX, minY, minZ, maxX, maxY, maxZ,
});

// Island with the relic room at the origin; a void to the east (x 20..30) with a far island.
const island = box(-30, -1, -30, 20, 0, 30);
const farIsland = box(30, -1, -30, 60, 0, 30);
const slots: GuardSlot[] = [{ zone: 2, x: 0, y: 0, z: 0 }];
const ONE_GUARD = { 1: [], 2: ['bot'], 3: [] } as const;

function player(over: Partial<GuardPlayerView> = {}): GuardPlayerView {
  return { x: 0, y: 0, z: 0, carrying: false, catchable: true, hidden: false, topSpeed: 6, ...over };
}

function makeSystem(colliders: AABB[], opts: { bus?: EventBus; onCatch?: () => void; tier?: Partial<GuardTier>; seed?: number } = {}) {
  const nav = new NavGrid(colliders);
  const tiers = { ...GUARD_TIERS, 2: { ...GUARD_TIERS[2], ...opts.tier } };
  const sys = new GuardSystem(nav, slots, {
    bus: opts.bus,
    onCatch: opts.onCatch,
    seed: opts.seed ?? 7,
    kinds: { 1: [...ONE_GUARD[1]], 2: [...ONE_GUARD[2]], 3: [...ONE_GUARD[3]] },
    tiers,
  });
  return { nav, sys, g: sys.guards[0]! };
}

/** Put the guard at its post looking at the player. */
function faceTo(g: { x: number; z: number; yaw: number }, px: number, pz: number) {
  g.yaw = Math.atan2(-(px - g.x), -(pz - g.z));
}

describe('GuardSystem (C1)', () => {
  it('places posts on walkable cells near each relic cluster', () => {
    const nav = new NavGrid([island]);
    const posts = computePosts(
      [
        { zone: 3, x: -10, y: 0, z: 0 },
        { zone: 3, x: -12, y: 0, z: 2 },
        { zone: 3, x: 10, y: 0, z: 0 },
      ],
      2,
      nav,
    );
    expect(posts).toHaveLength(2);
    for (const p of posts) expect(nav.isWalkable(p.x, p.z)).toBe(true);
    expect(Math.min(...posts.map((p) => p.x))).toBeLessThan(-5);
    expect(Math.max(...posts.map((p) => p.x))).toBeGreaterThan(5);
  });

  it('never alerts during a 10-minute idle soak with an empty-handed player nearby', () => {
    const bus = new EventBus();
    let alerts = 0;
    bus.on('GUARD_ALERT', () => alerts++);
    let caught = 0;
    const { sys, g } = makeSystem([island], { bus, onCatch: () => caught++ });
    for (let i = 0; i < 600 * 30; i++) {
      const t = i / 30;
      sys.update(1 / 30, { player: player({ x: g.postX + Math.cos(t * 0.3) * 6, z: g.postZ + Math.sin(t * 0.3) * 6 }), enabled: true });
    }
    expect(alerts).toBe(0);
    expect(caught).toBe(0);
    // Wandered but stayed home.
    expect(Math.hypot(g.x - g.postX, g.z - g.postZ)).toBeLessThan(4);
  });

  it('does nothing while disabled (tutorial / title), even with a carrier in its face', () => {
    let caught = 0;
    const { sys, g } = makeSystem([island], { onCatch: () => caught++ });
    for (let i = 0; i < 300; i++) {
      sys.update(1 / 30, { player: player({ x: g.x, z: g.z + 1, carrying: true }), enabled: false });
    }
    expect(caught).toBe(0);
    expect(g.state).toBe('idle');
  });

  it('spots a carrier after its reaction time, shouts "!" and chases', () => {
    const bus = new EventBus();
    const texts: string[] = [];
    bus.on('FLOATING_TEXT_REQUEST', ({ text }) => texts.push(text));
    let alerts = 0;
    bus.on('GUARD_ALERT', () => alerts++);
    const { sys, g } = makeSystem([island], { bus });
    const p = player({ x: g.postX, z: g.postZ - 8, carrying: true });
    faceTo(g, p.x, p.z);
    sys.update(1 / 30, { player: p, enabled: true });
    expect(g.state).toBe('spotting');
    // Not instant: still spotting a moment later.
    sys.update(0.2, { player: p, enabled: true });
    expect(g.state).toBe('spotting');
    for (let i = 0; i < 30; i++) sys.update(1 / 30, { player: p, enabled: true });
    expect(g.state).toBe('chase');
    expect(texts).toContain('!');
    expect(alerts).toBe(1);
  });

  it('a steal near the post turns the guard around and starts a chase within ~1 s', () => {
    const bus = new EventBus();
    const { sys, g } = makeSystem([island], { bus });
    const p = player({ x: g.postX + 4, z: g.postZ + 2, carrying: true });
    g.yaw = Math.atan2(p.x - g.x, p.z - g.z); // facing directly away
    sys.update(1 / 30, { player: player({ x: p.x, z: p.z }), enabled: true });
    bus.emit('LOOT_PICKED_UP', {
      loot: { id: 'x', name: 'Idol', rarity: 'rare', value: 1, weight: 0.1, meshName: 'relic_idol' } as never,
      zone: 2,
      position: { x: p.x, y: 0, z: p.z },
    });
    let t = 0;
    while (g.state !== 'chase' && t < 2) {
      sys.update(1 / 30, { player: p, enabled: true });
      t += 1 / 30;
    }
    expect(g.state).toBe('chase');
    expect(t).toBeLessThan(1.0);
  });

  it('catches a carrier who stands still, once, then cools down', () => {
    let caught = 0;
    const { sys, g } = makeSystem([island], { onCatch: () => caught++ });
    const p = player({ x: g.postX + 5, z: g.postZ, carrying: true });
    faceTo(g, p.x, p.z);
    for (let i = 0; i < 30 * 5; i++) sys.update(1 / 30, { player: p, enabled: true });
    expect(caught).toBe(1);
    expect(g.cooldown).toBeGreaterThan(0);
  });

  it('a heavily loaded thief who runs right after the steal always escapes (head start + speed ratio)', () => {
    const bus = new EventBus();
    let caught = 0;
    const { sys, g } = makeSystem([island], { bus, onCatch: () => caught++, tier: GUARD_TIERS[3] });
    // Steal 3.5 m from the post (the closest a slot gets), then run straight away at a slow 3.9 m/s.
    const p = player({ x: g.postX, z: g.postZ + 3.5, carrying: true, topSpeed: 3.9 });
    faceTo(g, p.x, p.z);
    bus.emit('LOOT_PICKED_UP', {
      loot: { id: 'x', name: 'Idol', rarity: 'rare', value: 1, weight: 0.36, meshName: 'relic_idol' } as never,
      zone: 2,
      position: { x: p.x, y: 0, z: p.z },
    });
    let chased = false;
    for (let i = 0; i < 30 * 8; i++) {
      p.z = Math.min(29, p.z + 3.9 / 30);
      sys.update(1 / 30, { player: p, enabled: true });
      chased ||= g.state === 'chase';
    }
    expect(chased).toBe(true);
    expect(caught).toBe(0);
  });

  it('cannot see through walls (line of sight)', () => {
    const wall = box(-1, 0, -6, 1, 4, 6);
    const { sys } = makeSystem([island, wall]);
    expect(sys.lineOfSight(-5, 0, 0, 5, 0, 0)).toBe(false);
    expect(sys.lineOfSight(-5, 0, 10, 5, 0, 10)).toBe(true);
  });

  it('gives up beyond its leash and walks back to its post', () => {
    const { sys, g } = makeSystem([island]);
    const p = player({ x: g.postX, z: g.postZ - 6, carrying: true, topSpeed: 7 });
    faceTo(g, p.x, p.z);
    for (let i = 0; i < 40; i++) sys.update(1 / 30, { player: p, enabled: true });
    expect(g.state).toBe('chase');
    // Player runs away faster than the guard, far past the leash.
    for (let i = 0; i < 30 * 6; i++) {
      p.z -= 7 / 30;
      sys.update(1 / 30, { player: p, enabled: true });
    }
    expect(['search', 'return', 'idle']).toContain(g.state);
    expect(Math.hypot(g.x - g.postX, g.z - g.postZ)).toBeLessThanOrEqual(GUARD_TIERS[2].leash + 1);
    for (let i = 0; i < 30 * 15; i++) sys.update(1 / 30, { player: p, enabled: true });
    expect(g.state).toBe('idle');
    expect(Math.hypot(g.x - g.postX, g.z - g.postZ)).toBeLessThan(4);
  });

  it('never walks off into the void while chasing toward it', () => {
    const { nav, sys, g } = makeSystem([island, farIsland], { tier: { leash: 60, lostSight: 99 } });
    // Player on the far island across the void, in plain sight.
    const p = player({ x: 35, z: g.postZ, carrying: true });
    faceTo(g, p.x, p.z);
    for (let i = 0; i < 30 * 10; i++) {
      sys.update(1 / 30, { player: p, enabled: true });
      expect(nav.isWalkable(g.x, g.z)).toBe(true);
    }
    expect(g.x).toBeLessThan(20.01);
  });

  it('ignores cloaked carriers', () => {
    const { sys, g } = makeSystem([island]);
    const p = player({ x: g.postX, z: g.postZ - 5, carrying: true, hidden: true });
    faceTo(g, p.x, p.z);
    for (let i = 0; i < 60; i++) sys.update(1 / 30, { player: p, enabled: true });
    expect(g.state).not.toBe('chase');
  });

  it('is deterministic for a seed', () => {
    const run = () => {
      const { sys, g } = makeSystem([island], { seed: 99 });
      for (let i = 0; i < 30 * 60; i++) sys.update(1 / 30, { player: player({ x: 25, z: 25 }), enabled: true });
      return [g.x, g.z, g.yaw];
    };
    expect(run()).toEqual(run());
  });

  it('builds instanced visuals: ≤ 1 draw call per guard kind + 1 for cones', () => {
    const nav = new NavGrid([island]);
    const sys = new GuardSystem(nav, [
      { zone: 1, x: -10, y: 0, z: 0 },
      { zone: 2, x: 0, y: 0, z: 0 },
      { zone: 2, x: 10, y: 0, z: 10 },
      { zone: 3, x: -10, y: 0, z: -20 },
      { zone: 3, x: 10, y: 0, z: -20 },
    ]);
    const vis = new GuardVisuals(sys, undefined, new THREE.MeshStandardMaterial());
    vis.update(1 / 30, { x: 0, z: 0 }, false);
    const meshes = vis.group.children.filter((c) => (c as THREE.Mesh).isMesh && c.visible);
    expect(meshes.length).toBeLessThanOrEqual(4);
    const geo = buildGuardGeometry('dog');
    expect(geo.getAttribute('aPivot')).toBeTruthy();
    expect(geo.getAttribute('aLimb')).toBeTruthy();
    vis.dispose();
  });
});
