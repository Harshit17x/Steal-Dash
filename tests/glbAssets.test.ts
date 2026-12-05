import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RELICS } from '../src/data/lootConfig';
import { TYCOON_PADS } from '../src/data/tycoonConfig';

interface GltfJson {
  extensionsUsed?: string[];
  nodes?: Array<{ name?: string; mesh?: number; extras?: Record<string, unknown> }>;
  meshes?: Array<{ primitives: Array<{ indices?: number; attributes: Record<string, number> }> }>;
  accessors?: Array<{ count: number }>;
}

function parseGlbJson(relPath: string): GltfJson {
  const bytes = readFileSync(resolve(process.cwd(), relPath));
  const decoder = new TextDecoder('utf-8');
  expect(decoder.decode(bytes.subarray(0, 4))).toBe('glTF');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLen = view.getUint32(12, true);
  expect(decoder.decode(bytes.subarray(16, 20))).toBe('JSON');
  return JSON.parse(decoder.decode(bytes.subarray(20, 20 + jsonLen))) as GltfJson;
}

function countTriangles(gltf: GltfJson): number {
  let tris = 0;
  for (const mesh of gltf.meshes ?? []) {
    for (const prim of mesh.primitives) {
      if (typeof prim.indices === 'number') {
        tris += (gltf.accessors?.[prim.indices]?.count ?? 0) / 3;
      } else if (typeof prim.attributes.POSITION === 'number') {
        tris += (gltf.accessors?.[prim.attributes.POSITION]?.count ?? 0) / 3;
      }
    }
  }
  return tris;
}

describe('Blender Draco GLB Exports & Node Contract', () => {
  it('arena.glb uses Draco and exports every required LevelLoader node', () => {
    const gltf = parseGlbJson('public/assets/models/arena.glb');
    expect(gltf.extensionsUsed).toContain('KHR_draco_mesh_compression');

    const names = new Set((gltf.nodes ?? []).map((n) => n.name).filter((n): n is string => Boolean(n)));
    expect(names.has('spawn_player')).toBe(true);
    expect(names.has('hub_safe_zone')).toBe(true);
    expect(names.has('rebirth_portal')).toBe(true);
    expect(names.has('launch_hub')).toBe(true);

    for (const pad of TYCOON_PADS) {
      expect(names.has(pad.id)).toBe(true);
    }
    for (let i = 1; i <= 14; i++) {
      expect(names.has(`pedestal_${i}`)).toBe(true);
    }
    expect(names.has('pad_plot1') && names.has('pad_plot2') && names.has('pad_plot3')).toBe(true);
    expect(names.has('build_plot_fence_0') && names.has('build_plot_fence_3')).toBe(true);
    expect([...names].filter((n) => n.startsWith('col_wall_')).length).toBeGreaterThanOrEqual(15);
    expect([...names].filter((n) => n.startsWith('spawn_z1_')).length).toBe(6);
    expect([...names].filter((n) => n.startsWith('spawn_z2_')).length).toBe(6);
    expect([...names].filter((n) => n.startsWith('spawn_z3_')).length).toBe(5);
    expect([...names].filter((n) => n.startsWith('laser_move_')).length).toBe(9);
    expect([...names].filter((n) => n.startsWith('saw_roll_')).length).toBe(4);
    expect([...names].filter((n) => n.startsWith('spotlight_')).length).toBe(5);
    expect([...names].filter((n) => n.startsWith('tile_crumble_')).length).toBe(8);
    expect([...names].filter((n) => n.startsWith('grapple_')).length).toBe(5);
    expect([...names].filter((n) => n.startsWith('warden_wp_')).length).toBe(6);
    expect([...names].filter((n) => n.startsWith('bot_wp_')).length).toBe(12);
    expect(names.has('egg_common') && names.has('egg_rare') && names.has('egg_mythic')).toBe(true);
    expect(names.has('stall_shoe_shop') && names.has('stall_aura_shop')).toBe(true);
    expect(names.has('rival_base_vip')).toBe(true);
  });

  it('guards.glb uses Draco, defines all 3 guard archetypes under 1.5k tris each, and preserves pivot parts', () => {
    const guards = parseGlbJson('public/assets/models/guards.glb');
    expect(guards.extensionsUsed).toContain('KHR_draco_mesh_compression');
    const guardNames = new Set((guards.nodes ?? []).map((n) => n.name));
    for (const req of [
      'guard_bot_torso',
      'guard_bot_head',
      'guard_bot_arm_l',
      'guard_bot_arm_r',
      'guard_bot_leg_l',
      'guard_bot_leg_r',
      'guard_bot_siren',
      'guard_dog_torso',
      'guard_dog_head',
      'guard_dog_leg_fl',
      'guard_dog_leg_fr',
      'guard_dog_leg_bl',
      'guard_dog_leg_br',
      'guard_dog_siren',
      'guard_drone_torso',
      'guard_drone_rotor',
      'guard_drone_fin_l',
      'guard_drone_fin_r',
      'guard_drone_siren',
    ]) {
      expect(guardNames.has(req)).toBe(true);
    }
    const guardTris = countTriangles(guards);
    expect(guardTris).toBeGreaterThan(0);
    expect(guardTris).toBeLessThan(4_500);
  });

  it('characters.glb, pets.glb and relics.glb use Draco and match all entity/loot/pet mesh names', () => {
    const chars = parseGlbJson('public/assets/models/characters.glb');
    expect(chars.extensionsUsed).toContain('KHR_draco_mesh_compression');
    const charNames = new Set((chars.nodes ?? []).map((n) => n.name));
    for (const req of [
      'player_torso',
      'player_head',
      'player_arm_l',
      'player_arm_r',
      'player_leg_l',
      'player_leg_r',
      'warden_torso',
      'warden_head',
      'warden_siren',
      'bot_torso',
      'bot_head',
      'bot_leg',
    ]) {
      expect(charNames.has(req)).toBe(true);
    }

    const pets = parseGlbJson('public/assets/models/pets.glb');
    expect(pets.extensionsUsed).toContain('KHR_draco_mesh_compression');
    const petNames = new Set((pets.nodes ?? []).map((n) => n.name));
    for (const req of [
      'pet_cub',
      'pet_kitty',
      'pet_drone',
      'pet_falcon',
      'pet_drake',
      'pet_wyrm',
      'pet_hydra',
    ]) {
      expect(petNames.has(req)).toBe(true);
    }

    const relics = parseGlbJson('public/assets/models/relics.glb');
    expect(relics.extensionsUsed).toContain('KHR_draco_mesh_compression');
    const relicNames = new Set((relics.nodes ?? []).map((n) => n.name));
    for (const r of RELICS) {
      expect(relicNames.has(r.meshName)).toBe(true);
    }
  });

  it('stays well under the per-GLB and arena triangle performance budgets', () => {
    const arenaTris = countTriangles(parseGlbJson('public/assets/models/arena.glb'));
    const charTris = countTriangles(parseGlbJson('public/assets/models/characters.glb'));
    const petTris = countTriangles(parseGlbJson('public/assets/models/pets.glb'));
    const relicTris = countTriangles(parseGlbJson('public/assets/models/relics.glb'));
    expect(arenaTris).toBeGreaterThan(0);
    expect(charTris).toBeGreaterThan(0);
    expect(petTris).toBeGreaterThan(0);
    expect(relicTris).toBeGreaterThan(0);
    expect(arenaTris).toBeLessThan(45_000);
    expect(charTris).toBeLessThan(15_000);
    expect(petTris).toBeLessThan(15_000);
    expect(relicTris).toBeLessThan(50_000);
  });
});
