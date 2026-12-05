import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { bakeOutline, INK_UV } from '../src/advanced/perf/OutlineBake';
import { forceSinglePassTransparent } from '../src/advanced/perf/SinglePass';
import { LodProxy } from '../src/advanced/perf/LodProxy';

describe('Draw-call diet (C7)', () => {
  it('bakes a closed, reversed, ink-coloured outline shell into the same geometry', () => {
    const src = new THREE.BoxGeometry(1, 1, 1);
    const g = bakeOutline(src, 0.05);
    const n = src.toNonIndexed().getAttribute('position').count;
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    expect(pos.count).toBe(n * 2);
    // Shell vertices sit outside the box, pushed along averaged (corner) normals: no cracks at edges.
    let maxAbs = 0;
    for (let i = n; i < n * 2; i++) maxAbs = Math.max(maxAbs, Math.abs(pos.getX(i)));
    expect(maxAbs).toBeGreaterThan(0.5);
    const corner = new Set<string>();
    for (let i = n; i < n * 2; i++) corner.add(`${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`);
    expect(corner.size).toBe(8); // welded: every box corner maps to exactly one shell point
    for (let i = n; i < n * 2; i++) {
      expect(uv.getX(i)).toBeCloseTo(INK_UV[0]);
      expect(uv.getY(i)).toBeCloseTo(INK_UV[1]);
    }
    // Reversed winding: face normal of the first shell triangle points inward.
    const a = new THREE.Vector3().fromBufferAttribute(pos, n);
    const b = new THREE.Vector3().fromBufferAttribute(pos, n + 1);
    const c = new THREE.Vector3().fromBufferAttribute(pos, n + 2);
    const fn = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
    const centroid = a.clone().add(b).add(c).divideScalar(3);
    expect(fn.dot(centroid)).toBeLessThan(0);
  });

  it('collapses transparent DoubleSide materials to a single pass, leaving others alone', () => {
    const root = new THREE.Group();
    const t = new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide });
    const o = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), t), new THREE.Mesh(new THREE.BoxGeometry(), o));
    expect(forceSinglePassTransparent(root)).toBe(1);
    expect(t.forceSinglePass).toBe(true);
    expect(o.forceSinglePass).toBe(false);
    expect(forceSinglePassTransparent(root)).toBe(0);
  });

  it('swaps a multi-part character for one merged mesh when far, with hysteresis', () => {
    const palette = new THREE.MeshStandardMaterial();
    const glow = new THREE.MeshBasicMaterial();
    const root = new THREE.Group();
    root.name = 'warden_root';
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 0.3), palette);
      m.position.set(i * 0.2, 1, 0);
      root.add(m);
    }
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), glow)); // eye: not merged
    const lod = new LodProxy(root, palette, 35, 4);
    expect(lod.mesh.geometry.getAttribute('position').count).toBe(6 * 36);
    const cam = new THREE.Vector3(0, 0, 10);
    lod.update(cam);
    expect(root.visible).toBe(true);
    expect(lod.mesh.visible).toBe(false);
    cam.z = 40;
    root.position.x = 3;
    lod.update(cam);
    expect(lod.isFar).toBe(true);
    expect(root.visible).toBe(false);
    expect(lod.mesh.matrix.elements[12]).toBeCloseTo(3); // follows the root
    cam.z = 33; // inside farDist but within hysteresis → stays far
    lod.update(cam);
    expect(lod.isFar).toBe(true);
    cam.z = 29;
    lod.update(cam);
    expect(lod.isFar).toBe(false);
    expect(root.visible).toBe(true);
  });
});
