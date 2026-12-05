/**
 * C7 — Bake a cartoon outline into a geometry (0 extra draw calls).
 *
 * Characters used to get their outline from a second mesh per body part
 * (BackSide black hull) — one extra draw call per part. This appends an
 * inflated, reversed-winding copy of the geometry to the geometry itself, with
 * its UVs on the palette's INK swatch, exactly like the Blender
 * `add_inverted_outline` used for relics. With FrontSide rendering only the
 * shell's far side shows, as a rim around the silhouette. Its normals point
 * inward, so the sun never lights it and it stays ink-dark.
 *
 * Vertices are pushed along *averaged* normals (by position) so flat-shaded
 * boxes don't crack open at their edges.
 */
import * as THREE from 'three';

/** Palette INK swatch (col 3, row 4 of the 8×8 grid) in glTF UV space. */
export const INK_UV: readonly [number, number] = [(3 + 0.5) / 8, (4 + 0.5) / 8];

export function bakeOutline(src: THREE.BufferGeometry, thickness = 0.028, inkUV: readonly [number, number] = INK_UV): THREE.BufferGeometry {
  const base = src.index ? src.toNonIndexed() : src.clone();
  const pos = base.getAttribute('position') as THREE.BufferAttribute;
  if (!base.getAttribute('normal')) base.computeVertexNormals();
  const nor = base.getAttribute('normal') as THREE.BufferAttribute;
  const n = pos.count;

  // Averaged normal per welded position.
  const key = (i: number) => `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
  const acc = new Map<string, THREE.Vector3>();
  for (let i = 0; i < n; i++) {
    const k = key(i);
    let v = acc.get(k);
    if (!v) acc.set(k, (v = new THREE.Vector3()));
    v.x += nor.getX(i);
    v.y += nor.getY(i);
    v.z += nor.getZ(i);
  }
  for (const v of acc.values()) if (v.lengthSq() > 1e-10) v.normalize();

  const outPos = new Float32Array(n * 2 * 3);
  const outNor = new Float32Array(n * 2 * 3);
  outPos.set(pos.array as Float32Array, 0);
  outNor.set(nor.array as Float32Array, 0);
  for (let t = 0; t < n; t += 3) {
    // Reverse winding: write vertices (a, c, b).
    const order = [t, t + 2, t + 1];
    for (let j = 0; j < 3; j++) {
      const i = order[j]!;
      const o = (n + t + j) * 3;
      const an = acc.get(key(i))!;
      outPos[o] = pos.getX(i) + an.x * thickness;
      outPos[o + 1] = pos.getY(i) + an.y * thickness;
      outPos[o + 2] = pos.getZ(i) + an.z * thickness;
      outNor[o] = -an.x;
      outNor[o + 1] = -an.y;
      outNor[o + 2] = -an.z;
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(outNor, 3));

  const uv = base.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const outUv = new Float32Array(n * 2 * 2);
  if (uv) outUv.set(uv.array as Float32Array, 0);
  for (let i = n; i < n * 2; i++) {
    outUv[i * 2] = inkUV[0];
    outUv[i * 2 + 1] = inkUV[1];
  }
  out.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));

  // Keep vertex colours if present (outline vertices get ink-black).
  const col = base.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (col) {
    const size = col.itemSize;
    const outCol = new Float32Array(n * 2 * size);
    for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) outCol[i * size + c] = col.getComponent(i, c);
    for (let i = n; i < n * 2; i++) {
      outCol[i * size] = 0.11;
      outCol[i * size + 1] = 0.14;
      outCol[i * size + 2] = 0.2;
      if (size === 4) outCol[i * size + 3] = 1;
    }
    out.setAttribute('color', new THREE.BufferAttribute(outCol, size));
  }
  base.dispose();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  out.userData.outlineBaked = true;
  return out;
}
