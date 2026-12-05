/**
 * C7 — three.js draws transparent DoubleSide materials twice (back faces, then
 * front faces) unless `forceSinglePass` is set. For our additive beams, cones and
 * thin FX the second pass is invisible, so collapse them to one draw call.
 * Returns how many materials were changed.
 */
import * as THREE from 'three';

export function forceSinglePassTransparent(root: THREE.Object3D): number {
  let changed = 0;
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) {
      if (mat.transparent && mat.side === THREE.DoubleSide && !mat.forceSinglePass) {
        mat.forceSinglePass = true;
        changed++;
      }
    }
  });
  return changed;
}
