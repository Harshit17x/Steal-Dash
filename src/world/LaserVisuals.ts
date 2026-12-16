import * as THREE from 'three';

export const BEAM_COLOR = {
  static: 0xff2244,
  sweep: 0xff1563,
  grid: 0xff1839,
  warmup: 0xffad17,
  off: 0x27eac4,
};

// Both outdoor hazards and vault courses use the same unlit signals. A frame
// with every instance hidden must never become a permanent culling bound.
export function laserBatch(name: string, count: number, geometry: THREE.BufferGeometry = new THREE.BoxGeometry(), opacity = 1) {
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({
    transparent: opacity < 1, opacity, depthWrite: opacity === 1,
    side: geometry instanceof THREE.PlaneGeometry ? THREE.DoubleSide : THREE.FrontSide,
    toneMapped: false, fog: false,
  }), count);
  mesh.name = name;
  mesh.frustumCulled = false;
  return mesh;
}
