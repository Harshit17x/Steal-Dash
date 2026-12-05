import * as THREE from 'three';

export interface BlobShadowEntry {
  x: number;
  y: number;
  z: number;
  radius: number;
}

const MAX_BLOB_SHADOWS = 48;

/**
 * Renders soft ground discs under characters, pets, and active relics
 * in 1 instanced draw call when dynamic sun shadows are disabled (low quality).
 */
export class BlobShadowPool {
  readonly mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();

  constructor() {
    const geo = new THREE.CircleGeometry(1.0, 12);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x0a1020,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_BLOB_SHADOWS);
    this.mesh.name = 'low_quality_blob_shadows';
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  update(enabled: boolean, entries: readonly BlobShadowEntry[], countOverride?: number): void {
    if (!enabled) {
      this.mesh.visible = false;
      return;
    }

    this.mesh.visible = true;
    const rawCount = countOverride ?? entries.length;
    const count = Math.min(rawCount, entries.length, MAX_BLOB_SHADOWS);
    for (let i = 0; i < count; i += 1) {
      const e = entries[i]!;
      this.dummy.position.set(e.x, e.y + 0.025, e.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(e.radius, 1, e.radius);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.count = count;
    if (count > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
