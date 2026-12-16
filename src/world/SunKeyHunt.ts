import * as THREE from 'three';
import type { Interactions } from '../advanced/interact/Interactions';
import type { GameStore } from '../state/GameStore';
import { SUN_KEYS } from '../data/sunKeys';
import { Scenery, GOLD, WHITE, TAU } from './islands/Scenery';

// The key silhouette and floor marker share an anchor with the interaction.
export function sunKeyHunt(store: GameStore, interactions: Interactions, root: THREE.Group,
  onFound: (name: string, reward: string, point: THREE.Vector3) => void) {
  const keys = SUN_KEYS.map((key) => {
    const point = new THREE.Vector3(key.x, 0.9, key.z);
    const art = new Scenery();
    art.disc(GOLD, 0, 0.54, 0, 0.55, 0.22, 8);
    for (const side of [-1, 1]) {
      art.disc(key.color, 0, 0.54, 0.14 * side, 0.35, 0.1, 8);
      art.box(WHITE, 0, 0.54, 0.2 * side, 0.25, 0.25, 0.07, 0, 0, Math.PI / 4);
    }
    art.box(GOLD, 0, -0.41, 0, 0.23, 1.14, 0.22);
    for (const y of [-0.52, -0.88]) art.box(GOLD, 0.22, y, 0, 0.49, 0.22, 0.22);
    const mesh = art.mesh('sun_key_' + key.id, false);
    mesh.position.copy(point);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.84, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: key.color }));
    ring.position.set(key.x, 0.055, key.z);
    mesh.visible = ring.visible = !store.state.sunKeys.includes(key.id);
    root.add(mesh, ring);
    interactions.register({
      id: mesh.name, position: point, radius: 2.25, maxDy: 1.9, holdTime: 0.3,
      color: '#ffc43b', label: 'Collect Sun Key', canUse: () => mesh.visible,
      onComplete: () => {
        const reward = store.collectSunKey(key.id);
        mesh.visible = ring.visible = false;
        if (reward) onFound(key.name, reward, point);
      },
    });
    return mesh;
  });
  const halo = new Scenery();
  for (let i = 0; i < 8; i++) halo.at(0, 0, 0, TAU * i / 8).gem(0, 0, 3.6, 0.39, GOLD, 0xffff8a);
  const crown = halo.mesh('sun_key_fountain_halo', false);
  crown.position.set(0, 5, 12);
  root.add(crown);

  // A wish at the fountain summons a family of bath ducks. The surprise
  // is repeatable and doesn't change currency or collection progress.
  const ducks = new Scenery();
  for (let i = 0; i < 5; i++) {
    const orbit = ducks.at(0, 0, 0, i * 0.48);
    const duck = orbit.at(0, 0, 3.14, Math.PI / 2, i === 0 ? 1.2 : 0.8);
    duck.rock(0xffcc21, 0, 0, 0, 0.36, 0.34, 0.49);
    duck.rock(0xffdd33, 0, 0.34, 0.28, 0.29, 0.29, 0.29);
    duck.box(0xff7714, 0, 0.29, 0.56, 0.32, 0.11, 0.25);
    for (const side of [-1, 1]) {
      duck.rock(0x242037, 0.18 * side, 0.4, 0.472, 0.051, 0.066, 0.065);
      duck.rock(0xffa511, 0.29 * side, 0.06, -0.09, 0.13, 0.17, 0.3);
    }
    if (i === 0) duck.drum(0x272249, 0, 0.66, 0.28, 0.21, 0.22, 8);
  }
  const flock = ducks.mesh('wish_ducks', false);
  flock.visible = false;
  flock.position.z = 12;
  root.add(flock);
  let clock = 0, wishStart = -Infinity;
  interactions.register({
    id: 'fountain_wish', position: { x: 0, y: 0.6, z: 16.6 }, radius: 1.85,
    holdTime: 0.65, maxDy: 1.5, label: 'Make a wish', color: '#6beeff',
    canUse: () => clock - wishStart > 13,
    onComplete: () => { wishStart = clock; },
  });
  return (time: number) => {
    clock = time;
    const age = time - wishStart;
    flock.visible = age < 12;
    if (flock.visible) {
      flock.rotation.y = age * TAU / 12;
      flock.position.y = 0.87 + 0.09 * Math.sin(age * 6) - 1.4 * Math.max(0, 1 - age, age - 11);
    }
    crown.visible = store.state.sunKeys.length === SUN_KEYS.length;
    crown.rotation.y = time * 0.49;
    for (const k of keys) {
      k.rotation.y = time * 1.6;
      k.position.y = 1.4 + Math.sin(time * 2.6) * 0.21;
    }
  };
}
