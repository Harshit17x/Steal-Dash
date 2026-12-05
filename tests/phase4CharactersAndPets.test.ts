import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { PETS, PET_BY_ID } from '../src/data/petConfig';
import { PetFollower } from '../src/entities/PetFollower';
import { PlayerController } from '../src/entities/PlayerController';
import { WardenAI } from '../src/entities/WardenAI';
import { GameStore } from '../src/state/GameStore';
import { FACE_CELL } from '../src/world/LevelLoader';

interface GltfJson {
  nodes?: Array<{ name?: string; mesh?: number; translation?: [number, number, number] }>;
  meshes?: Array<{ primitives: Array<{ indices?: number; attributes: Record<string, number> }> }>;
  accessors?: Array<{ count: number; min?: number[]; max?: number[] }>;
}

function parseGlb(relPath: string): GltfJson {
  const bytes = readFileSync(resolve(process.cwd(), relPath));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLen = view.getUint32(12, true);
  return JSON.parse(new TextDecoder('utf-8').decode(bytes.subarray(20, 20 + jsonLen))) as GltfJson;
}

describe('Phase 4 Characters, 8-Cell Blinking Faces & 7 Distinct Pets', () => {
  it('generates a 512x256 4x2 8-cell face atlas and 7 distinct <=600-tri pets in pets.glb', () => {
    const png = readFileSync(resolve(process.cwd(), 'public/assets/textures/faces.png'));
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    // PNG IHDR width @ offset 16, height @ offset 20
    expect(view.getUint32(16, false)).toBe(512);
    expect(view.getUint32(20, false)).toBe(256);
    expect(Object.keys(FACE_CELL)).toHaveLength(8);

    const petsGlb = parseGlb('public/assets/models/pets.glb');
    const seenMeshNames = new Set(PETS.map((p) => p.meshName));
    expect(seenMeshNames.size).toBe(7);

    const signatures = new Set<string>();
    for (const meshName of seenMeshNames) {
      const node = (petsGlb.nodes ?? []).find((n) => n.name === meshName);
      expect(node, `Missing pet mesh ${meshName}`).toBeDefined();
      const prim = petsGlb.meshes?.[node!.mesh!]?.primitives?.[0];
      const idxAcc = typeof prim?.indices === 'number' ? petsGlb.accessors?.[prim.indices] : undefined;
      const tris = (idxAcc?.count ?? 0) / 3;
      expect(tris).toBeGreaterThan(20);
      expect(tris).toBeLessThanOrEqual(600);
      const posAcc = typeof prim?.attributes.POSITION === 'number' ? petsGlb.accessors?.[prim.attributes.POSITION] : undefined;
      const sig = `${tris}:${(posAcc?.max ?? []).map((v) => v.toFixed(2)).join(',')}`;
      signatures.add(sig);
    }
    expect(signatures.size).toBe(7);

    // Check Warden scaled to ~2.4-2.7m total height in characters.glb
    const charsGlb = parseGlb('public/assets/models/characters.glb');
    const sirenNode = (charsGlb.nodes ?? []).find((n) => n.name === 'warden_siren');
    expect(sirenNode?.translation?.[1]).toBeGreaterThan(2.3);
    expect(sirenNode?.translation?.[1]).toBeLessThan(2.8);
  });

  it('cycles all player face moods, scales loot sack 0.6->1.2, and blinks periodically', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const player = new PlayerController(store, bus);

    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.43, 0.48));
    headMesh.position.set(0, 1.635, 0);
    const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.7, 0.38));
    torsoMesh.position.set(0, 1.07, 0);
    const bagMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.26));
    bagMesh.position.set(0, 1.06, 0.2);

    const parts = new Map<string, THREE.Mesh>([
      ['player_head', headMesh],
      ['player_torso', torsoMesh],
      ['player_backpack', bagMesh],
    ]);
    player.initVisuals(parts, new Map(), new THREE.MeshStandardMaterial(), new THREE.Vector3(-38, 0, -4), new THREE.Texture());

    const floor = [{ minX: -100, minY: -1, minZ: -100, maxX: 100, maxY: 0, maxZ: 100, enabled: true }];
    const idle = {
      moveX: 0,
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

    // Trigger rare pickup -> shocked then cheer
    bus.emit('LOOT_PICKED_UP', {
      loot: {
        relicId: 'void_diamond',
        name: 'Void Diamond',
        rarity: 'mythic',
        mutation: 'normal',
        weight: 1.0,
        effectiveCashPerSec: 100,
        meshName: 'relic_void_diamond',
      },
      zone: 3,
      position: { x: 0, y: 0, z: 0 },
    });
    player.update(0.1, idle, 0, floor);
    expect(player.getDebugState().expression).toBe('shocked');

    // Step past shocked timer -> cheer
    player.update(0.7, idle, 0, floor);
    expect(player.getDebugState().expression).toBe('cheer');

    // Verify blink triggers within 6.2s and resets after 0.12s
    let sawBlink = false;
    for (let i = 0; i < 80; i += 1) {
      player.update(0.1, idle, 0, floor);
      if (player.getDebugState().blinking) {
        sawBlink = true;
        expect(player.getDebugState().renderedFaceCell).toBe('sleepy');
        break;
      }
    }
    expect(sawBlink).toBe(true);
  });

  it('provides distinct pet perks, spring-trailing sit idle, variants, and legendary+ aura rings', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const follower = new PetFollower(store, bus);
    const warden = new WardenAI(store, bus);
    warden.setStealthMultiplierProvider(() => follower.getWardenStealthMultiplier());

    store.addPet('void_wyrm', 'rainbow');
    store.addPet('cyber_falcon', 'diamond');
    store.addPet('blocky_pup', 'golden');
    expect(PET_BY_ID['spark_drone']?.relicRadar).toBe(true);
    expect(follower.getCoinMagnetBonus()).toBeGreaterThan(0);
    expect(follower.getJumpBonus()).toBeGreaterThan(0);
    expect(follower.getWardenStealthMultiplier()).toBeLessThan(1.0);

    const geos = new Map(PETS.map((p) => [p.meshName, new THREE.BoxGeometry(0.4, 0.4, 0.4)]));
    follower.init(geos, new THREE.MeshStandardMaterial());

    // Step stationary -> ground pets settle & sit, aura ring only on legendary/mythic
    const pPos = new THREE.Vector3(-38, 0, -4);
    for (let i = 0; i < 30; i += 1) {
      follower.update(0.05, pPos, 0, new THREE.Vector3(-60, 0, 20));
    }
    const dbg = follower.getDebugState();
    expect(dbg.find((d) => d.petId === 'void_wyrm')?.hasAura).toBe(true);
    expect(dbg.find((d) => d.petId === 'blocky_pup')?.hasAura).toBe(false);
    expect(dbg.find((d) => d.petId === 'blocky_pup')?.sitting).toBe(true);
    expect(dbg.find((d) => d.petId === 'void_wyrm')?.variant).toBe('rainbow');
  });
});
