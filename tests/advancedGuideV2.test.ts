import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { AABB } from '../src/core/Physics';
import { NavGrid } from '../src/advanced/guide/NavGrid';
import { GuideDirector, CHASED_COLOR, EXPERT_AFTER_SEC } from '../src/advanced/guide/GuideDirector';
import type { GuideTarget } from '../src/advanced/guide/GuideArrows';

const box = (minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): AABB => ({
  minX, minY, minZ, maxX, maxY, maxZ,
});
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const relic: GuideTarget = { position: vec(40, 0, 0), color: 0xffd34d, kind: 'relic' };
const home = [{ x: -38, y: 0, z: -4 }, { x: 0, y: 0, z: 23 }];

function step(d: GuideDirector, secs: number, over: Partial<Parameters<GuideDirector['update']>[0]> = {}) {
  let out: GuideTarget | null = null;
  for (let t = 0; t < secs; t += 0.1) {
    out = d.update({ dt: 0.1, player: { x: 10, y: 0, z: 0 }, moving: true, base: relic, chaser: null, safe: home, ...over });
  }
  return out;
}

describe('Guide v2 (C8)', () => {
  it.each(['donate','drop','home'])('keeps the %s hand-in during pursuit and steers around the chaser', kind => {
    const d = new GuideDirector(0, vec);
    const base = { position: vec(-32, 0, 20), kind, pinned: true };
    const out = step(d, 0.2, { base, chaser: { x: 11, z: 1 } })!;
    expect(d.mode).toBe('chased');
    expect(out.position).toBe(base.position);
    expect(out.kind).toBe(kind);
    expect(out.avoid?.[0]).toMatchObject({ x: 11, z: 1 });
  });
  it('keeps automatic guide hints separate from the player locator countdown', () => {
    const d = new GuideDirector(EXPERT_AFTER_SEC + 1, vec);
    step(d, 0.2);
    expect(d.alpha).toBe(1);
    expect(d.locatorRemaining).toBe(0);
    step(d, 0.2, {locator:true});
    expect(d.locatorRemaining).toBe(4);
  });
  it('chased mode points to the nearest safe point in red-orange and avoids the chaser', () => {
    const d = new GuideDirector(0, vec);
    const out = step(d, 0.2, { chaser: { x: 12, z: 0 } })!;
    expect(d.mode).toBe('chased');
    expect(out.color).toBe(CHASED_COLOR);
    expect(out.position.x).toBe(0); // hub centre is nearer than home from (10, 0)
    expect(out.position.z).toBe(23);
    expect(out.avoid?.[0]).toMatchObject({ x: 12, z: 0 });
    // Chase over → back to the normal objective.
    expect(step(d, 0.2)).toBe(relic);
  });

  it('stays visible for new players, retires for experts, and returns when idle or for a new objective type', () => {
    const fresh = new GuideDirector(0, vec);
    step(fresh, 5);
    expect(fresh.alpha).toBe(1);

    const pro = new GuideDirector(EXPERT_AFTER_SEC + 1, vec);
    step(pro, 1); // first sighting of 'relic' shows it briefly…
    step(pro, 14); // …then it fades away
    expect(pro.mode).toBe('retired');
    expect(pro.alpha).toBe(0);
    step(pro, 21, { moving: false }); // idle > 20 s → back
    expect(pro.alpha).toBeGreaterThan(0.5);
    step(pro, 14);
    expect(pro.alpha).toBe(0);
    step(pro, 1, { base: { position: vec(0, 0, 0), kind: 'buy' } }); // never-seen type → shown
    expect(pro.mode).toBe('normal');
    expect(pro.alpha).toBeGreaterThan(0);
    // Chased always shows, even for experts.
    step(pro, 20, { chaser: { x: 12, z: 0 } });
    expect(pro.alpha).toBe(1);
  });

  it('NavGrid temp avoid bends the route around the chaser and restores the cost field', () => {
    const g = new NavGrid([box(-30, -1, -30, 30, 0, 30)]);
    const before = Float32Array.from(g.penalty);
    const straight = g.findPath(-20, 0, 0, 20, 0, 0);
    const bent = g.withTempAvoid([{ x: 0, z: 0, r: 7, cost: 16 }], () => g.findPath(-20, 0, 0, 20, 0, 0));
    expect(Math.max(...straight.points.map((p) => Math.abs(p.z)))).toBeLessThan(2);
    expect(Math.max(...bent.points.map((p) => Math.abs(p.z)))).toBeGreaterThan(4);
    expect(Array.from(g.penalty)).toEqual(Array.from(before));
  });
});
