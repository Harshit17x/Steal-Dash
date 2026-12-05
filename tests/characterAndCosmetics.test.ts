import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { HAT_COSMETICS, SHIRT_COSMETICS } from '../src/data/cosmeticConfig';
import { PlayerController } from '../src/entities/PlayerController';
import { AdManager } from '../src/sdk/AdManager';
import { CrazyGamesService } from '../src/sdk/CrazyGamesService';
import { GameStore } from '../src/state/GameStore';
import { CURRENT_SAVE_VERSION, sanitizeSaveData } from '../src/state/SaveManager';
import { EconomySystem } from '../src/systems/EconomySystem';
import { ModalManager } from '../src/ui/ModalManager';

describe('Phase 3 Character Overhaul & Cosmetics', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('ships faces.png atlas and new character/hat GLB nodes', () => {
    const faces = readFileSync(resolve(process.cwd(), 'public/assets/textures/faces.png'));
    expect(faces.byteLength).toBeGreaterThan(100);

    const bytes = readFileSync(resolve(process.cwd(), 'public/assets/models/characters.glb'));
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const jsonLen = view.getUint32(12, true);
    const gltf = JSON.parse(new TextDecoder('utf-8').decode(bytes.subarray(20, 20 + jsonLen))) as {
      nodes?: Array<{ name?: string }>;
    };
    const names = new Set((gltf.nodes ?? []).map((n) => n.name).filter((n): n is string => Boolean(n)));
    for (const req of [
      'player_backpack',
      'bot_arm',
      'bot_hat',
      'hat_beanie',
      'hat_cap',
      'hat_tophat',
      'hat_crown',
      'hat_hood',
    ]) {
      expect(names.has(req)).toBe(true);
    }
  });

  it('migrates v1 save data cleanly to v2 with default cosmetics', () => {
    const v1Save = {
      version: 1,
      lastSavedTimestamp: 123456,
      cash: 2500,
      totalCashEarned: 5000,
      rebirths: 1,
      unlockedPads: ['pad_ped2'],
      pedestals: [{ slotIndex: 0, relicId: 'gold_bar', mutation: 'golden' }],
      pets: [{ uid: 'p1', petId: 'blocky_pup', isGolden: false, equipped: true }],
      unlockedGadgets: ['dash'],
      equippedGadget: 'dash',
      settings: { muted: true, quality: 'low' },
    };

    const migrated = sanitizeSaveData(v1Save);
    expect(migrated.version).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.cash).toBe(2500);
    expect(migrated.rebirths).toBe(1);
    expect(migrated.unlockedPads).toEqual(['pad_ped2']);
    expect(migrated.pedestals.length).toBe(1);
    expect(migrated.pets.length).toBe(1);
    expect(migrated.unlockedGadgets).toEqual(['dash']);
    expect(migrated.cosmetics.shirtId).toBe('shirt_blue');
    expect(migrated.cosmetics.hatId).toBe('hat_beanie');
    expect(migrated.cosmetics.unlockedIds).toContain('shirt_blue');
  });

  it('allows buying and equipping cosmetics in Shop Cosmetics tab', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    store.addCash(1000);
    const economy = new EconomySystem(store, bus);
    const sdk = new CrazyGamesService(bus);
    const adMgr = new AdManager(sdk, { setAdPaused: () => {} }, { setAdMute: () => {} }, bus);

    const host = document.createElement('div');
    const modals = new ModalManager(host, store, economy, adMgr, bus);
    modals.openShopModal('cosmetics');

    expect(SHIRT_COSMETICS.length).toBeGreaterThanOrEqual(4);
    expect(HAT_COSMETICS.length).toBeGreaterThanOrEqual(5);

    // Buy Crimson Dash shirt ($250)
    const buyBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('$250')
    ) as HTMLButtonElement;
    expect(buyBtn).toBeDefined();
    buyBtn.click();

    expect(store.state.cash).toBe(750);
    expect(store.state.cosmetics.shirtId).toBe('shirt_crimson');
    expect(store.state.cosmetics.unlockedIds).toContain('shirt_crimson');
    modals.dispose();
  });

  it('swaps face expression and runs procedural animation states', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const player = new PlayerController(store, bus);

    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.43, 0.48));
    headMesh.position.set(0, 1.635, 0);
    const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.7, 0.38));
    torsoMesh.position.set(0, 1.07, 0);
    const parts = new Map<string, THREE.Mesh>([
      ['player_head', headMesh],
      ['player_torso', torsoMesh],
    ]);

    const mat = new THREE.MeshStandardMaterial();
    const tex = new THREE.Texture();
    player.initVisuals(parts, new Map(), mat, new THREE.Vector3(0, 0, 22), tex);

    const floor = [{ minX: -30, minY: -1, minZ: -30, maxX: 30, maxY: 0, maxZ: 30, enabled: true }];
    const idleSnap = {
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

    player.update(1 / 60, idleSnap, 0, floor);
    expect(player.getDebugState().expression).toBe('happy');

    store.heldLoot = {
      relicId: 'gold_bar',
      name: 'Gold Bar',
      rarity: 'common',
      mutation: 'normal',
      weight: 0.12,
      effectiveCashPerSec: 12,
      meshName: 'relic_gold_bar',
    };
    player.update(1 / 60, idleSnap, 0, floor);
    expect(player.getDebugState().expression).toBe('determined');

    store.wardenState = 'CHASE';
    player.update(1 / 60, idleSnap, 0, floor);
    expect(player.getDebugState().expression).toBe('panic');
  });
});
