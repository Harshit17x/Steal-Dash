import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { GameStore } from '../src/state/GameStore';
import { ArenaDecor } from '../src/world/ArenaDecor';
import { HazardManager } from '../src/world/HazardManager';
import { LootSpawner } from '../src/world/LootSpawner';

describe('Phase 4 Map Landmarks, Dressing & Telegraphing', () => {
  it('exports vault landmark, zone gates, floor arrows, chevrons & dressing in arena.glb', () => {
    const bytes = readFileSync(resolve(process.cwd(), 'public/assets/models/arena.glb'));
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const jsonLen = view.getUint32(12, true);
    const gltf = JSON.parse(new TextDecoder('utf-8').decode(bytes.subarray(20, 20 + jsonLen))) as {
      nodes?: Array<{ name?: string }>;
    };
    const names = new Set((gltf.nodes ?? []).map((n) => n.name).filter((n): n is string => Boolean(n)));

    for (const req of [
      'deco_vault_landmark',
      'deco_gate_z1',
      'deco_gate_z2',
      'deco_gate_z3',
      'deco_home_plot',
      'deco_home_arrows',
      'deco_hazard_chevrons',
      'deco_z1_props',
      'deco_z2_railings',
    ]) {
      expect(names.has(req)).toBe(true);
    }
  });

  it('adds hazard emitter boxes, floor shadow lines, and saw groove tracks', () => {
    const store = new GameStore();
    const hm = new HazardManager(store);
    const box = new THREE.BoxGeometry(1, 1, 1);
    hm.init(
      [
        {
          id: 'laser_move_z1_1',
          kind: 'laser',
          basePosition: new THREE.Vector3(0, 1.1, 11),
          size: new THREE.Vector3(14, 0.25, 0.25),
          axis: 'x',
          range: 4,
          speed: 1.6,
          phase: 0,
          radius: 0.2,
          warningDuration: 0.65,
          respawnDuration: 2.4,
          geometry: box,
        },
        {
          id: 'saw_roll_z2_1',
          kind: 'saw',
          basePosition: new THREE.Vector3(0, 0.85, -11.5),
          size: new THREE.Vector3(1.8, 1.8, 0.3),
          axis: 'x',
          range: 8,
          speed: 2,
          phase: 0,
          radius: 0.9,
          warningDuration: 0.65,
          respawnDuration: 2.4,
          geometry: box,
        },
      ],
      [],
      new THREE.MeshStandardMaterial()
    );

    const instancedCount = hm.group.children.filter((c) => c instanceof THREE.InstancedMesh).length;
    // laser + laserGlow + laserEmitters + laserFloorLine + saw + sawTracks = 6 InstancedMeshes
    expect(instancedCount).toBe(6);
  });

  it('creates instanced display stands in LootSpawner and Zone 3 alarms in ArenaDecor', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const spawner = new LootSpawner(store, bus);
    spawner.init(
      [new THREE.Vector3(-5, 0.5, 5)],
      [new THREE.Vector3(5, 0.5, -10)],
      [new THREE.Vector3(0, 0.5, -40)],
      new Map([['relic_gold_bar', new THREE.BoxGeometry(0.5, 0.3, 0.3)]]),
      new THREE.MeshStandardMaterial()
    );
    const instCount = spawner.group.children.filter((c) => c instanceof THREE.InstancedMesh).length;
    // stands + beams + 9 relic instanced meshes
    expect(instCount).toBeGreaterThanOrEqual(3);

    const decor = new ArenaDecor(store);
    expect(decor.group.getObjectByName('arena_z3_coins')).toBeDefined();
    expect(decor.group.getObjectByName('arena_z3_alarms')).toBeDefined();
    store.wardenState = 'CHASE';
    decor.update(0.1);
  });
});
