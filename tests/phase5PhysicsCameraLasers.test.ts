import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { raycastCollidersDistance } from '../src/core/GameEngine';
import type { InputSnapshot } from '../src/core/InputManager';
import type { AABB } from '../src/core/Physics';
import { PlayerController } from '../src/entities/PlayerController';
import { GameStore } from '../src/state/GameStore';
import {
  computeLaserHitboxHalfExtents,
  evaluateLaserPulseState,
  HazardManager,
} from '../src/world/HazardManager';
import { LootSpawner } from '../src/world/LootSpawner';

interface GltfRoot {
  nodes?: Array<{
    name?: string;
    translation?: [number, number, number];
    extras?: Record<string, unknown>;
  }>;
}

function readArenaNodes(): NonNullable<GltfRoot['nodes']> {
  const glbPath = path.resolve(process.cwd(), 'public/assets/models/arena.glb');
  const buf = readFileSync(glbPath);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const jsonLen = view.getUint32(12, true);
  const jsonText = new TextDecoder('utf-8').decode(buf.subarray(20, 20 + jsonLen));
  const parsed = JSON.parse(jsonText) as GltfRoot;
  return parsed.nodes ?? [];
}

describe('Phase 5: Camera slab collision, lasers, stun & obstacle validation', () => {
  it('pulls camera distance in before hitting any of 10 surrounding hub walls', () => {
    const walls: AABB[] = [];
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const cx = Math.cos(ang) * 5.0;
      const cz = Math.sin(ang) * 5.0;
      walls.push({
        minX: cx - 1.2,
        minY: 0,
        minZ: cz - 1.2,
        maxX: cx + 1.2,
        maxY: 5,
        maxZ: cz + 1.2,
      });
    }

    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);
      const hitDist = raycastCollidersDistance(0, 1.4, 0, dx, 0, dz, 11, walls);
      expect(hitDist).toBeLessThan(5.0);
      const clampedDist = Math.max(2.0, hitDist - 0.3);
      const camX = dx * clampedDist;
      const camZ = dz * clampedDist;
      const w = walls[i]!;
      const insideWall =
        camX > w.minX && camX < w.maxX && 1.4 > w.minY && 1.4 < w.maxY && camZ > w.minZ && camZ < w.maxZ;
      expect(insideWall).toBe(false);
    }
  });

  it('protects the camera near plane on a grazing corner while ignoring an unlocked gate', () => {
    const gate = { minX: 0.12, maxX: 2, minY: 0, maxY: 4, minZ: 3, maxZ: 4, enabled: true };
    const distance = (r: number) => raycastCollidersDistance(0, 1, 0, 0, 0, 1, 8, [gate], r);
    expect(distance(0)).toBe(8);
    expect(distance(0.14)).toBeCloseTo(2.86);
    gate.enabled = false;
    expect(distance(0.14)).toBe(8);
  });

  it('restores the moving beam and its warning line together when a zone wakes up', () => {
    const bus = new EventBus(), store = new GameStore(bus);
    const hm = new HazardManager(store);
    hm.init([{
      id: 'laser_move_z2', kind: 'laser', zone: 'z2',
      basePosition: new THREE.Vector3(-50, 0.95, -30), size: new THREE.Vector3(0.16, 0.2, 12),
      axis: 'x', range: 4, speed: 1, phase: 0, isGrid: false, radius: 6,
      warningDuration: 0.4, respawnDuration: 3, geometry: new THREE.BoxGeometry(18, 0.15, 0.15),
    }], [], new THREE.MeshStandardMaterial());
    const player = new PlayerController(store, bus);
    const core = hm.group.getObjectByName('laser_core') as THREE.InstancedMesh;
    const warning = hm.group.getObjectByName('laser_warning') as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    hm.update(0.5, player, { hub: true, z1: true, z2: false, z3: false });
    for (const mesh of [core, warning]) {
      mesh.getMatrixAt(0, m);
      expect(m.elements[10]).toBe(0);
    }
    hm.update(0.5, player);
    for (const mesh of [core, warning]) {
      mesh.getMatrixAt(0, m);
      expect(mesh.frustumCulled).toBe(false);
      expect(m.elements[10]).toBeCloseTo(12);
      expect(m.elements[12]).toBeCloseTo(-50 + 4 * Math.sin(1));
      expect(m.elements[14]).toBeCloseTo(-30);
    }
  });

  it('gives grid lasers a 0.6s non-lethal warmup before turning deadly and uses 80% hitbox thickness', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const hm = new HazardManager(store);
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);

    // Phase = 0: cycle 0..1.2 off, 1.2..1.8 warmup (0.6s), 1.8..3.6 active
    expect(evaluateLaserPulseState(0.5, 0, true).state).toBe('off');
    const warm = evaluateLaserPulseState(1.4, 0, true);
    expect(warm.state).toBe('warmup');
    expect(warm.scale).toBeLessThan(0.5);
    expect(evaluateLaserPulseState(2.2, 0, true).state).toBe('active');

    const [hx, hy, hz] = computeLaserHitboxHalfExtents({ x: 10, y: 0.25, z: 0.25 });
    expect(hx).toBeCloseTo(4.0);
    expect(hy).toBeCloseTo(0.1);
    expect(hz).toBeCloseTo(0.1);

    hm.init(
      [
        {
          id: 'laser_move_z3_1',
          kind: 'laser',
          zone: 'z3',
          basePosition: new THREE.Vector3(0, 0.9, 0),
          size: new THREE.Vector3(10, 0.25, 0.25),
          axis: 'x',
          range: 0,
          speed: 0,
          phase: 0,
          isGrid: true,
          radius: 5,
          warningDuration: 0.4,
          respawnDuration: 3.0,
          geometry: boxGeo,
        },
      ],
      [],
      new THREE.MeshStandardMaterial()
    );

    const player = new PlayerController(store, bus);
    player.position.set(0, 0, 0);

    // Advance into warmup window (1.4s total elapsed): non-lethal, anyLaserWarmup true
    const warmTick = hm.update(1.4, player);
    expect(warmTick.anyLaserWarmup).toBe(true);
    expect(warmTick.hitReason).toBeNull();

    // Advance into active window (2.2s total elapsed): intersecting capsule triggers hit
    const activeTick = hm.update(0.8, player);
    expect(activeTick.hitReason).toBe('laser');
  });

  it('stuns player for 0.6s and drops relic in-place for 8s instead of teleporting home', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const player = new PlayerController(store, bus);
    const spawner = new LootSpawner(store, bus);
    spawner.init(
      [new THREE.Vector3(-40, 0.5, 10)],
      [],
      [],
      new Map([['relic_gold_bar', new THREE.BoxGeometry(0.4, 0.3, 0.3)]]),
      new THREE.MeshStandardMaterial()
    );

    player.position.set(-20, 0, -25);
    store.heldLoot = {
      relicId: 'relic_gold_bar',
      name: 'Gold Bar',
      rarity: 'rare',
      mutation: 'normal',
      weight: 0.3,
      effectiveCashPerSec: 12,
      meshName: 'relic_gold_bar',
    };

    const dropped = player.triggerHazardStun(0, 8.5, 0.6);
    expect(dropped?.relicId).toBe('relic_gold_bar');
    expect(player.isStunned()).toBe(true);
    expect(player.isRespawning()).toBe(false);
    expect(store.heldLoot).toBeNull();
    expect(player.position.x).toBe(-20);

    spawner.spawnDroppedRelic(dropped!, player.position, 8.0);
    expect(spawner.getDroppedRelicCount()).toBe(1);

    const floor: AABB = { minX: -60, minY: -1, minZ: -60, maxX: 60, maxY: 0, maxZ: 60 };
    const snapMove: InputSnapshot = {
      moveX: 1,
      moveZ: 0,
      jumpPressed: false,
      jumpHeld: false,
      gadgetPressed: false,
      interactPressed: false,
      emotePressed: false,
      cameraYawDelta: 0,
      cameraPitchDelta: 0,
      cameraZoomDelta: 0,
    };

    // During stun, input cannot drive velocity; after stun expires at ~0.7s, walking onto drop reclaims it
    for (let i = 0; i < 45; i++) {
      player.update(1 / 60, snapMove, 0, [floor]);
      spawner.update(1 / 60, player);
    }
    expect(player.isStunned()).toBe(false);

    // Move back to the drop spot at (-20, 0, -25) to reclaim before 8s expires
    player.position.set(-20, 0.15, -25);
    spawner.update(1 / 60, player);
    expect(store.heldLoot?.relicId).toBe('relic_gold_bar');
    expect(spawner.getDroppedRelicCount()).toBe(0);
  });

  it('validates rebuilt arena.glb laser heights (<=1.1m) and gaps (<=3.5m)', () => {
    const nodes = readArenaNodes();
    const byName = new Map(nodes.map((n) => [n.name ?? '', n]));

    // Every horizontal laser sits at Y <= 0.98 so top edge <= 1.1m
    for (const n of nodes) {
      if ((n.name ?? '').startsWith('laser_move_')) {
        const y = n.translation?.[1] ?? 0;
        const axis = String(n.extras?.axis ?? 'x');
        if (axis !== 'y') {
          expect(y).toBeLessThanOrEqual(0.98);
        }
      }
    }

    // Z2 catwalk <-> moving platforms gaps are <= 3.5m
    const catwalkX = byName.get('col_wall_z2_catwalk')?.translation?.[0] ?? -56;
    const plat1X = byName.get('plat_move_z2_1')?.translation?.[0] ?? -63;
    const plat2X = byName.get('plat_move_z2_2')?.translation?.[0] ?? -48.5;
    const gap1 = catwalkX - 3.25 - (plat1X + 2.2);
    const gap2 = plat2X - 2.2 - (catwalkX + 3.25);
    expect(gap1).toBeGreaterThan(0);
    expect(gap1).toBeLessThanOrEqual(3.5);
    expect(gap2).toBeGreaterThan(0);
    expect(gap2).toBeLessThanOrEqual(3.5);
  });
});
