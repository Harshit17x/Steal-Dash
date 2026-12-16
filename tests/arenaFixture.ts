import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { LevelLoader } from '../src/world/LevelLoader';

// Use the arena's actual anchor and collider bounds without starting Draco workers.
export function loadArena() {
  const bytes = readFileSync('public/assets/models/arena.glb');
  const size = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + size)));
  const scene = new THREE.Group();
  for (const node of json.nodes) {
    let anchor = new THREE.Object3D();
    if (node.mesh !== undefined) {
      const attr = json.meshes[node.mesh].primitives[0].attributes.POSITION;
      const { min, max } = json.accessors[attr];
      const size = new THREE.Vector3().fromArray(max).sub(new THREE.Vector3().fromArray(min));
      const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
      geo.translate(min[0] + size.x / 2, min[1] + size.y / 2, min[2] + size.z / 2);
      anchor = new THREE.Mesh(geo);
    }
    anchor.name = node.name;
    anchor.userData = node.extras ?? {};
    if (node.translation) anchor.position.fromArray(node.translation);
    scene.add(anchor);
  }
  const loader = new LevelLoader();
  const level = loader['parseArena']({ scene } as GLTF, new THREE.MeshStandardMaterial());
  loader.dispose();
  return level;
}
