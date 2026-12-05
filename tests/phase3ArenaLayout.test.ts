import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { PlayerController } from '../src/entities/PlayerController';
import { GameStore } from '../src/state/GameStore';
import { HudController } from '../src/ui/HudController';
import { HazardManager } from '../src/world/HazardManager';
import { distanceToAABBXZ, resolveZoneAtPoint, type ZoneId } from '../src/world/LevelLoader';

interface GltfNode {
  name?: string;
  mesh?: number;
  translation?: [number, number, number];
  extras?: Record<string, unknown>;
}

interface GltfJson {
  nodes?: GltfNode[];
  meshes?: Array<{ primitives: Array<{ attributes: Record<string, number> }> }>;
  accessors?: Array<{ count: number; min?: number[]; max?: number[] }>;
}

function parseArenaGltf(): { gltf: GltfJson; nodes: Map<string, GltfNode> } {
  const bytes = readFileSync(resolve(process.cwd(), 'public/assets/models/arena.glb'));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLen = view.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder('utf-8').decode(bytes.subarray(20, 20 + jsonLen))) as GltfJson;
  const nodes = new Map<string, GltfNode>();
  for (const n of gltf.nodes ?? []) {
    if (n.name) nodes.set(n.name, n);
  }
  return { gltf, nodes };
}

describe('Phase 3 Hub-and-Spokes Arena Layout, Zone Culling & Minimap', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('exports hub-and-spokes islands, bridges, black market, rebirth gate, fountain & 30m tower', () => {
    const { gltf, nodes } = parseArenaGltf();
    for (const req of [
      'zone_bounds_hub',
      'zone_bounds_z1',
      'zone_bounds_z2',
      'zone_bounds_z3',
      'col_wall_bridge_z1_floor',
      'col_wall_bridge_z2_floor',
      'col_wall_bridge_z2_to_spine_floor',
      'col_wall_bridge_z3_floor',
      'col_wall_plaza_fountain',
      'deco_plaza_fountain',
      'deco_vault_landmark',
      'deco_vault_beacon',
      'black_market_kiosk',
      'rebirth_shortcut_gate',
      'plat_move_z2_1',
      'plat_move_z2_2',
      'launch_vault',
    ]) {
      expect(nodes.has(req)).toBe(true);
    }

    // Check 30 m Gold Tower height from POSITION accessor
    const towerNode = nodes.get('deco_vault_landmark')!;
    const posAccIdx = gltf.meshes?.[towerNode.mesh!]?.primitives?.[0]?.attributes.POSITION;
    const posAcc = typeof posAccIdx === 'number' ? gltf.accessors?.[posAccIdx] : undefined;
    expect(posAcc?.max?.[1]).toBeGreaterThanOrEqual(29.5);

    // Check explicit zone boxes do not overlap each other
    const zones = (['hub', 'z1', 'z2', 'z3'] as const).map((z) => {
      const n = nodes.get(`zone_bounds_${z}`)!;
      const [x = 0, _y = 0, zPos = 0] = n.translation ?? [0, 0, 0];
      const hx = Number(n.extras?.halfX ?? 0);
      const hz = Number(n.extras?.halfZ ?? 0);
      return { z, minX: x - hx, maxX: x + hx, minZ: zPos - hz, maxZ: zPos + hz };
    });
    for (let i = 0; i < zones.length; i += 1) {
      for (let j = i + 1; j < zones.length; j += 1) {
        const a = zones[i]!;
        const b = zones[j]!;
        const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
        const oz = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
        expect(ox > 0.01 && oz > 0.01).toBe(false);
      }
    }
  });

  it('has zero AABB overlaps across all exported non-floor collider, pad, pedestal & hazard nodes', () => {
    const { gltf } = parseArenaGltf();
    const boxes: Array<{ name: string; min: [number, number, number]; max: [number, number, number] }> = [];
    for (const node of gltf.nodes ?? []) {
      const name = node.name ?? '';
      if (
        typeof node.mesh !== 'number' ||
        name.endsWith('_floor') ||
        name.startsWith('deco_') ||
        name.startsWith('bot_') ||
        name.startsWith('spawn_') ||
        name.startsWith('warden_wp_')
      ) {
        continue;
      }
      if (name.startsWith('build_') && !node.extras?.isCollider) continue;
      const accIdx = gltf.meshes?.[node.mesh]?.primitives?.[0]?.attributes.POSITION;
      const acc = typeof accIdx === 'number' ? gltf.accessors?.[accIdx] : undefined;
      if (!acc?.min || !acc?.max) continue;
      const [tx = 0, ty = 0, tz = 0] = node.translation ?? [0, 0, 0];
      boxes.push({
        name,
        min: [acc.min[0]! + tx, acc.min[1]! + ty, acc.min[2]! + tz],
        max: [acc.max[0]! + tx, acc.max[1]! + ty, acc.max[2]! + tz],
      });
    }

    expect(boxes.length).toBeGreaterThan(30);
    for (let i = 0; i < boxes.length; i += 1) {
      const a = boxes[i]!;
      for (let j = i + 1; j < boxes.length; j += 1) {
        const b = boxes[j]!;
        const ox = Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0]);
        const oy = Math.min(a.max[1], b.max[1]) - Math.max(a.min[1], b.min[1]);
        const oz = Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2]);
        expect(ox > 0.02 && oy > 0.02 && oz > 0.02, `Overlap: ${a.name} vs ${b.name}`).toBe(false);
      }
    }
  });

  it('places 4 rival bases >= 22 m apart and achieves spawn sightline + <= 10s/25s first relic timing', () => {
    const { nodes } = parseArenaGltf();
    const rivalPos = ['rival_base_1', 'rival_base_vip', 'rival_base_2', 'rival_base_3'].map((id) => {
      const [x = 0, _y = 0, z = 0] = nodes.get(id)!.translation ?? [0, 0, 0];
      return { id, x, z };
    });
    for (let i = 0; i < rivalPos.length; i += 1) {
      for (let j = i + 1; j < rivalPos.length; j += 1) {
        const d = Math.hypot(rivalPos[i]!.x - rivalPos[j]!.x, rivalPos[i]!.z - rivalPos[j]!.z);
        expect(d).toBeGreaterThanOrEqual(22);
      }
    }

    const spawn = nodes.get('spawn_player')!;
    const [sx = 0, _sy = 0, sz = 0] = spawn.translation ?? [0, 0, 0];
    const [tx = 0, _ty = 0, tz = 0] = nodes.get('deco_vault_landmark')!.translation ?? [0, 0, 0];
    const [bx = 0, _by = 0, bz = 0] = nodes.get('deco_home_plot')!.translation ?? [0, 0, 0];

    const yaw = Number(spawn.extras?.yaw ?? -1.5);
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);

    const angleTo = (x: number, z: number) => {
      const dx = x - sx;
      const dz = z - sz;
      const len = Math.hypot(dx, dz);
      const dot = Math.max(-1, Math.min(1, (dx * fx + dz * fz) / len));
      return (Math.acos(dot) * 180) / Math.PI;
    };

    expect(angleTo(tx, tz)).toBeLessThanOrEqual(90);
    expect(angleTo(bx, bz)).toBeLessThanOrEqual(90);

    // Commute timing at 6.0 m/s base speed (and 5.1 m/s carrying gold bar)
    const [r1x = 0, _r1y = 0, r1z = 0] = nodes.get('spawn_z1_1')!.translation ?? [0, 0, 0];
    const [p1x = 0, _p1y = 0, p1z = 0] = nodes.get('pedestal_1')!.translation ?? [0, 0, 0];
    const bridgeMouthX = -45;
    const bridgeMouthZ = 20;
    const goDist = Math.hypot(bridgeMouthX - sx, bridgeMouthZ - sz) + Math.hypot(r1x - bridgeMouthX, r1z - bridgeMouthZ);
    const backDist = Math.hypot(bridgeMouthX - r1x, bridgeMouthZ - r1z) + Math.hypot(p1x - bridgeMouthX, p1z - bridgeMouthZ);
    expect(goDist / 6.0).toBeLessThanOrEqual(10);
    expect(goDist / 6.0 + backDist / 5.1).toBeLessThanOrEqual(25);
  });

  it('culls and freezes distant zone hazards (> 70 m) while moving platforms carry the player', () => {
    const store = new GameStore();
    const hm = new HazardManager(store);
    const player = new PlayerController(store, new EventBus());
    const box = new THREE.BoxGeometry(1, 1, 1);

    const dynamicCols = hm.init(
      [
        {
          id: 'plat_move_z2_1',
          kind: 'platform',
          zone: 'z2',
          basePosition: new THREE.Vector3(-68, 2.75, -38),
          size: new THREE.Vector3(4.4, 0.5, 4.4),
          axis: 'z',
          range: 5,
          speed: 1.6,
          phase: 0,
          radius: 2.2,
          warningDuration: 0.6,
          respawnDuration: 2,
          geometry: box,
        },
        {
          id: 'laser_move_z1_1',
          kind: 'laser',
          zone: 'z1',
          basePosition: new THREE.Vector3(-76, 1.1, 30),
          size: new THREE.Vector3(0.25, 0.25, 10),
          axis: 'x',
          range: 3,
          speed: 1.5,
          phase: 0,
          radius: 0.2,
          warningDuration: 0.6,
          respawnDuration: 2,
          geometry: box,
        },
      ],
      [],
      new THREE.MeshStandardMaterial()
    );
    expect(dynamicCols.length).toBe(1);

    const bounds: Record<ZoneId, { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number }> = {
      hub: { minX: -45, minY: -2, minZ: -12, maxX: 45, maxY: 16, maxZ: 58 },
      z1: { minX: -110, minY: -2, minZ: 2, maxX: -60, maxY: 16, maxZ: 38 },
      z2: { minX: -92, minY: -2, minZ: -56, maxX: -36, maxY: 16, maxZ: -16 },
      z3: { minX: -30, minY: -2, minZ: -74, maxX: 30, maxY: 32, maxZ: -30 },
    };
    const farEast = { x: 35, z: 38 };
    expect(distanceToAABBXZ(farEast, bounds.z1)).toBeGreaterThan(70);
    expect(resolveZoneAtPoint(bounds, { x: -78, z: -36 })).toBe('z2');

    player.position.set(-68, 3.0, -38);
    player.group.position.copy(player.position);
    hm.update(0.1, player, { hub: true, z1: false, z2: true, z3: false });
    expect(dynamicCols[0]!.enabled).toBe(true);
    expect(player.position.z).not.toBeCloseTo(-38, 4);

    hm.update(0.1, player, { hub: true, z1: false, z2: false, z3: false });
    expect(dynamicCols[0]!.enabled).toBe(false);
  });

  it('renders top-right minimap chip and activates home compass arrow when carrying loot', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const hud = new HudController(document.body, store, bus, {
      onOpenShop: () => {},
      onOpenPets: () => {},
      onOpenQuests: () => {},
      onOpenRebirth: () => {},
      onOpenSettings: () => {},
      onTriggerInteract: () => {},
    });

    const mm = document.body.querySelector('.hud-minimap-chip');
    const arrow = document.body.querySelector('.hud-mm-home-arrow') as HTMLElement | null;
    expect(mm).toBeTruthy();
    expect(arrow?.classList.contains('hidden')).toBe(true);

    hud.updateMinimap(-80, -30, true);
    expect(arrow?.classList.contains('hidden')).toBe(false);
    expect(arrow?.style.transform).toContain('rotate(');
  });
});
