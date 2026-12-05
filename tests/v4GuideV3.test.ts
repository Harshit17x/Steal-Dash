import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { COURSES } from '../src/data/courseConfig';
import { courseRoute, doorApproach, pieceIndexAt } from '../src/advanced/parkour/CourseRoute';
import { pieceGap } from '../src/advanced/parkour/CourseValidator';
import { canClear } from '../src/advanced/parkour/JumpMetrics';
import { GuideDirector, LOCATOR_SHOW_SEC } from '../src/advanced/guide/GuideDirector';
import { GuideArrows, type GuidePoint } from '../src/advanced/guide/GuideArrows';
import { NavGrid } from '../src/advanced/guide/NavGrid';
import type { GuideTarget } from '../src/advanced/guide/GuideArrows';

const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

describe('V4 D6 guide v3 — course traversal links', () => {
  it('truth test: a follower walking the drawn route reaches every cage (each hop clearable at walk speed)', () => {
    for (const c of COURSES) {
      // Start from every piece before the cage (a respawn at any checkpoint).
      const cageI = c.pieces.findIndex((p) => p.kind === 'cage');
      for (let start = 0; start < cageI; start++) {
        const route = courseRoute(c, start);
        const last = route[route.length - 1]!;
        expect(last).toMatchObject({ x: c.pieces[cageI]!.x, z: c.pieces[cageI]!.z });
        for (let i = start + 1; i <= cageI; i++) {
          const g = pieceGap(c.pieces[i - 1]!, c.pieces[i]!);
          const ok = g.gap <= 0.25 || canClear(g.gap, g.dy, 6, { mantle: true });
          expect(ok, `${c.id} hop ${i - 1}→${i}`).toBe(true);
          // Real gaps are drawn as jumps, never as ground chevrons over the void.
          if (g.gap > 0.25) expect(route[i - start]!.jump, `${c.id} hop ${i}`).toBe(true);
        }
      }
    }
  });

  it('routes back to the exit after the cage, and finds the piece under the player', () => {
    for (const c of COURSES) {
      const r = courseRoute(c, 0, 'exit');
      expect(r[r.length - 1]).toMatchObject({ x: c.pieces[c.pieces.length - 1]!.x });
      const p = c.pieces[3]!;
      expect(pieceIndexAt(c, p.x, p.y + 0.01, p.z)).toBe(3);
      const d = doorApproach(c);
      const s = c.shell;
      expect(d.x > s.minX && d.x < s.maxX && d.z > s.minZ && d.z < s.maxZ).toBe(false);
    }
  });

  it('GuideArrows uses the route override and lifts jump segments into an arc', () => {
    const grid = new NavGrid([{ minX: -20, maxX: 20, minY: -1, maxY: 0, minZ: -20, maxZ: 20 }], {});
    const arrows = new GuideArrows(grid);
    const pts: GuidePoint[] = [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: -6 },
      { x: 0, y: 0.4, z: -10, jump: true },
    ];
    arrows.routeOverride = () => pts;
    arrows.update(0.016, vec(0, 0, 0), { position: vec(0, 0.4, -10), kind: 'relic' });
    expect(arrows.currentPath.length).toBe(3);
    expect(arrows.currentPath[2]!.jump).toBe(true);
    expect(arrows.lastReached).toBe(true);
    expect(arrows.arrowCount).toBeGreaterThan(2);
  });
});

describe('V4 D6 guide v3 — on-demand policy', () => {
  const relic: GuideTarget = { position: vec(40, 0, 0), color: 0xffd34d, kind: 'relic' };
  const run = (d: GuideDirector, secs: number, over: Partial<Parameters<GuideDirector['update']>[0]> = {}) => {
    for (let t = 0; t < secs; t += 0.1) d.update({ dt: 0.1, player: { x: 0, y: 0, z: 0 }, moving: true, base: relic, chaser: null, safe: [{ x: 0, y: 0, z: 23 }], ...over });
  };

  it('defaults off after the tutorial, the locator shows it for 4 s, chased always shows', () => {
    const d = new GuideDirector(0, vec);
    run(d, 0.1, { retireAfterTutorial: true }); // first sighting of 'relic' only flashes for experts by playtime
    run(d, 3, { retireAfterTutorial: true });
    expect(d.mode).toBe('retired');
    expect(d.alpha).toBe(0);
    run(d, 0.1, { retireAfterTutorial: true, locator: true });
    run(d, LOCATOR_SHOW_SEC - 0.6, { retireAfterTutorial: true });
    expect(d.mode).toBe('normal');
    run(d, 2, { retireAfterTutorial: true });
    expect(d.mode).toBe('retired');
    run(d, 0.2, { retireAfterTutorial: true, chaser: { x: 3, z: 0 } });
    expect(d.mode).toBe('chased');
  });

  it('tutorial objectives are never retired', () => {
    const d = new GuideDirector(0, vec);
    run(d, 3, { retireAfterTutorial: true, base: { position: vec(5, 0, 0), kind: 'tutorial' } });
    expect(d.mode).toBe('normal');
  });
});
