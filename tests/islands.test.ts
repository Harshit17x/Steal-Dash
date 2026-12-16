import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { NavGrid } from '../src/advanced/guide/NavGrid';
import { LOBBY_BOT_PROFILES } from '../src/data/botConfig';
import { COURSES } from '../src/data/courseConfig';
import { HOUSE_TOWER } from '../src/data/layoutV4';
import { LevelLoader } from '../src/world/LevelLoader';
import { buildIslands } from '../src/world/islands/Islands';
import { TUNNELS } from '../src/world/islands/HeistRoutes';
import { HOMES } from '../src/world/islands/Residences';

// Use the arena's actual anchor and collider bounds without starting Draco workers.
function loadArena() {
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

describe('island layout', () => {
  const level = loadArena();
  const { plaza, swingPendulum, setOverview } = buildIslands(level);
  const { x: sx, z: sz } = level.playerSpawn;
  const nav = new NavGrid(level.staticColliders);
  const reachable = (x: number, z: number) => {
    const label = 'walk from spawn to ' + [x, z].join(', ');
    expect(nav.heightAt(x, z), label).toBeCloseTo(0);
    expect(nav.findPath(sx, 0, sz, x, 0, z).reached, label).toBe(true);
  };

  it('gives each of the seven rivals a different accessible base around the player yard', () => {
    expect(HOMES).toHaveLength(8);
    expect(level.rivalBases.size).toBe(7);
    expect(LOBBY_BOT_PROFILES.map(p => p.rivalBaseId).sort()).toEqual([...level.rivalBases.keys()].sort());
    for (const { id, position } of level.rivalBases.values()) {
      expect(level.arenaGroup.getObjectByName(id)).toBeDefined();
      reachable(position.x, position.z);
    }
    expect(level.pedestals.length).toBeGreaterThan(0);
    for (const { position } of level.pedestals) reachable(position.x, position.z);
    reachable(HOUSE_TOWER.terminal.x, HOUSE_TOWER.terminal.z);
    for (const x of [-40, 0, 50]) reachable(x, 61);
  });

  it('leaves the spawn-to-bank sprint clear and every shop accessible', () => {
    expect(level.hubInteractables).toHaveLength(9);
    for (const { position } of level.hubInteractables) reachable(position.x, position.z);
    const bar = level.spawnsZ1[0]!;
    expect(bar.z).toBe(sz);
    for (let x = sx; x >= bar.x; x--) {
      for (const offset of [-3, 0, 3]) expect(nav.heightAt(x, sz + offset)).toBe(0);
    }
  });

  it('opens a direct Laser Hall route when unlocked and closes it again after reset', () => {
    const check = () => nav.findPath(-40, 0, 0, -40, 0, -20).points;
    const length = check().length;
    expect(nav.heightAt(-40, -13)).toBeGreaterThan(3);
    plaza.setLaserOpen(true);
    nav.refresh();
    expect(nav.heightAt(-40, -13)).toBe(0);
    expect(check().length).toBeLessThan(length);
    plaza.setLaserOpen(false);
    nav.refresh();
    expect(nav.heightAt(-40, -13)).toBeGreaterThan(3);
  });

  it('keeps the three escape tunnels, loot and six course entrances open', () => {
    for (const t of TUNNELS) {
      reachable(t.x + Math.sin(t.yaw), t.z + Math.cos(t.yaw));
      reachable(t.exitX, t.exitZ);
    }
    for (const p of [...level.spawnsZ1, ...level.spawnsZ2, ...level.spawnsZ3]) {
      expect(level.staticColliders.some(c => c.enabled !== false &&
        c.minY < p.y + 1.3 && c.maxY > p.y + 0.1 &&
        c.minX < p.x + 0.38 && c.maxX > p.x - 0.38 &&
        c.minZ < p.z + 0.38 && c.maxZ > p.z - 0.38), 'loot at ' + p.toArray()).toBe(false);
    }
    for (const { door, shell } of COURSES) {
      if (door.side === 'n') reachable(door.center, shell.minZ - 1);
      else if (door.side === 'w') reachable(shell.minX - 1, door.center);
      else throw new Error('Check new course entrance');
    }
  });

  it('swaps the cottage and its collision together for the house tower', () => {
    const cottage = level.arenaGroup.getObjectByName('player_starter_cottage')!;
    plaza.showStarter(false);
    nav.refresh();
    expect(cottage.visible).toBe(false);
    expect(nav.heightAt(HOUSE_TOWER.x, HOUSE_TOWER.z)).toBe(0);
    plaza.showStarter(true);
    nav.refresh();
    expect(cottage.visible).toBe(true);
    expect(nav.heightAt(HOUSE_TOWER.x, HOUSE_TOWER.z)).toBeGreaterThan(6);
  });

  it('restores neighboring scenery without changing the shortcut state after map previews', () => {
    const bank = level.arenaGroup.getObjectByName('gold_bank')!;
    const walls = level.arenaGroup.getObjectByName('island_z1')!;
    const gate = plaza.group.getObjectByName('shortcut_gate_-40')!;
    plaza.setLaserOpen(true);
    setOverview('z2');
    expect([bank, walls, plaza.group].every(group => !group.visible)).toBe(true);
    setOverview('hub');
    expect(plaza.group.visible).toBe(true);
    expect(bank.visible).toBe(false);
    setOverview(null);
    expect([bank, walls, plaza.group].every(group => group.visible)).toBe(true);
    expect(gate.visible).toBe(false);
    plaza.setLaserOpen(false);
  });

  it('checks the moving weight against the player instead of its entire swing area', () => {
    const center = { x: -46, y: 0, z: -34 };
    expect(swingPendulum(0, center)).toBe(true);
    expect(swingPendulum(1, center)).toBe(false);
    expect(swingPendulum(0, { ...center, z: -38 })).toBe(false);
  });
});
