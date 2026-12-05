/**
 * C7 — Far LOD for multi-part characters (the Warden).
 *
 * The Warden is ~10 draw calls (one per limb + eye + siren + face). Beyond
 * `farDist` from the camera it's a tiny figure, so we swap it for one merged,
 * static-pose mesh that follows the root's transform: 1 draw call. Only meshes
 * using `material` (the shared palette) are merged; glowing/transparent bits
 * (eye, siren, face decal) are dropped from the proxy. Hysteresis avoids
 * flicker at the threshold.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export class LodProxy {
  readonly mesh: THREE.Mesh;
  private far = false;

  constructor(
    private root: THREE.Object3D,
    material: THREE.Material,
    private farDist = 35,
    private hysteresis = 4,
  ) {
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    const parts: THREE.BufferGeometry[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.material !== material) return;
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()) as THREE.BufferGeometry;
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
      parts.push(g);
    });
    const merged = parts.length ? mergeGeometries(parts, false) : null;
    parts.forEach((p) => p !== merged && p.dispose());
    this.mesh = new THREE.Mesh(merged ?? new THREE.BufferGeometry(), material);
    this.mesh.name = `${root.name || 'lod'}_far`;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    this.mesh.castShadow = false;
  }

  /** Call once per frame with the camera position. */
  update(camera: THREE.Vector3): void {
    const d = camera.distanceTo(this.root.getWorldPosition(_p));
    const wantFar = this.far ? d > this.farDist - this.hysteresis : d > this.farDist;
    this.far = wantFar && this.mesh.geometry.getAttribute('position') !== undefined;
    this.root.visible = !this.far;
    this.mesh.visible = this.far;
    if (this.far) {
      this.root.updateMatrixWorld();
      this.mesh.matrix.copy(this.root.matrixWorld);
      this.mesh.matrixWorldNeedsUpdate = true;
    }
  }

  get isFar(): boolean {
    return this.far;
  }

  dispose(): void {
    this.root.visible = true;
    this.mesh.geometry.dispose();
  }
}

const _p = new THREE.Vector3();
