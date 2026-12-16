import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import type { AABB } from '../src/core/Physics';
import { PlayerController } from '../src/entities/PlayerController';
import { WardenAI } from '../src/entities/WardenAI';
import { GameStore } from '../src/state/GameStore';
import { GadgetSystem } from '../src/systems/GadgetSystem';

describe('WardenAI FSM & Gadget evasion', () => {
  const safeZone: AABB = { minX: -20, minY: -2, minZ: 16, maxX: 20, maxY: 12, maxZ: 45 };

  it('transitions PATROL -> ALERT -> CHASE -> RETURN when player enters hub or uses Cloak', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const player = new PlayerController(store, bus);
    const warden = new WardenAI(store, bus);

    warden.init(new Map(), [new THREE.Vector3(0, 0, -35), new THREE.Vector3(5, 0, -35)], new THREE.MeshStandardMaterial());
    expect(warden.getState()).toBe('PATROL');

    // Place player directly in front of Warden inside Zone 3
    player.position.set(0, 0, -42);
    warden.update(0.016, player, safeZone, null, false);
    expect(warden.getState()).toBe('ALERT');

    // The player has a brief warning before pursuit starts.
    for (let i = 0; i < 45; i++) warden.update(0.016, player, safeZone, null, false);
    expect(warden.getState()).toBe('ALERT');
    for (let i = 0; i < 7; i++) warden.update(0.016, player, safeZone, null, false);
    expect(warden.getState()).toBe('CHASE');

    // Activate Ghost Cloak -> Warden immediately returns
    player.setCloakActive(true);
    warden.update(0.016, player, safeZone, null, false);
    expect(warden.getState()).toBe('RETURN');
  });

  it('activates Holo-Decoy to lure Warden and enforces cooldown', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const player = new PlayerController(store, bus);
    const gadgets = new GadgetSystem(store, bus);

    store.unlockGadget('decoy');
    player.position.set(2, 0, -36);

    expect(gadgets.tryUseEquippedGadget(player)).toBe(true);
    expect(gadgets.getActiveDecoyPosition()).not.toBeNull();
    expect(store.gadgetCooldownRemaining).toBeGreaterThan(0);

    // Second immediate use blocked by cooldown
    expect(gadgets.tryUseEquippedGadget(player)).toBe(false);
  });
});
