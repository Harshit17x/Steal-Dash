import * as THREE from 'three';
import { describe, it, expect, vi } from 'vitest';
import { Interactions } from '../src/advanced/interact/Interactions';
import { SUN_KEYS } from '../src/data/sunKeys';
import { PETS } from '../src/data/petConfig';
import { GameStore } from '../src/state/GameStore';
import { sanitizeSaveData } from '../src/state/SaveManager';
import { sunKeyHunt } from '../src/world/SunKeyHunt';
import { animateCompanion, companion } from '../src/entities/Companion';

describe('Sun Key hunt', () => {
  it('cancels interrupted holds and grants each reward just once, in any order', () => {
    const store = new GameStore();
    const root = new THREE.Group();
    const interactions = new Interactions();
    const onReward = vi.fn();
    const update = sunKeyHunt(store, interactions, root, onReward);
    const crown = root.getObjectByName('sun_key_fountain_halo')!;
    update(0);
    expect(crown.visible).toBe(false);
    for (const { id, x, z } of [...SUN_KEYS].reverse()) {
      const ctx = { x, z, y: 0, yaw: 0, held: true, pressed: false, blocked: false };
      const mesh = root.getObjectByName('sun_key_' + id)!;
      interactions.update(0.3, { ...ctx, held: false });
      interactions.update(0.18, ctx);
      interactions.update(0.1, { ...ctx, blocked: true });
      interactions.update(0.01, { ...ctx, held: false });
      interactions.update(0.18, ctx);
      expect(mesh.visible).toBe(true);
      interactions.update(0.14, ctx);
      expect(mesh.visible).toBe(false);
      expect(store.collectSunKey(id)).toBeNull();
    }
    expect(onReward).toHaveBeenCalledTimes(4);
    expect(store.state.diamonds).toBe(6);
    expect(store.state.pets).toMatchObject([{ petId: 'blocky_pup' }, { petId: 'cyber_falcon', variant: 'golden' }]);
    update(1);
    expect(crown.visible).toBe(true);
    store.applyRebirth();
    const restored = new GameStore(undefined, sanitizeSaveData(JSON.parse(JSON.stringify(store.exportSnapshot()))));
    expect(restored.state.sunKeys).toHaveLength(4);
    expect(restored.state.pets.at(-1)?.variant).toBe('golden');
    expect(restored.collectSunKey('hub')).toBeNull();
    expect(sanitizeSaveData({ sunKeys: ['z1', 'z1', 'oops'] }).sunKeys).toEqual(['z1']);
    expect(sanitizeSaveData({}).sunKeys).toEqual([]);
  });

  it('reveals the fountain surprise for one lap without granting extra keys', () => {
    const root = new THREE.Group(), interactions = new Interactions(), store = new GameStore();
    const animate = sunKeyHunt(store, interactions, root, vi.fn());
    const ducks = root.getObjectByName('wish_ducks')!;
    animate(5);
    expect(ducks.visible).toBe(false);
    const ctx = { x: 0, y: 0, z: 17, yaw: 0, held: true, pressed: false, blocked: false };
    for (let tick = 0; tick < 50; tick++) interactions.update(1 / 60, ctx);
    animate(7);
    expect(ducks.visible).toBe(true);
    animate(18);
    expect(ducks.visible).toBe(false);
    expect(store.state.sunKeys).toEqual([]);
  });

  it('shares pet geometry without sharing the poses of moving parts', () => {
    for (const { id } of PETS) {
      const a = companion(id);
      const b = companion(id);
      expect(a.geometry).toBe(b.geometry);
      expect(a.geometry.getAttribute('color').count).toBeGreaterThan(100);
      if (id === 'spark_drone') continue;
      animateCompanion(a, 0.13, false);
      expect(a.children[0]!.rotation.equals(b.children[0]!.rotation)).toBe(false);
    }
  });
});
