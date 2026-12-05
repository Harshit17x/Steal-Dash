import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { PetFollower } from '../src/entities/PetFollower';
import { PlayerController } from '../src/entities/PlayerController';
import { GameStore } from '../src/state/GameStore';
import { HazardManager } from '../src/world/HazardManager';

describe('HazardManager crumble tiles & PetFollower bonuses', () => {
  it('crumble tiles shake, drop collider, and respawn after duration', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const player = new PlayerController(store, bus);
    const hazards = new HazardManager(store);

    const colliders = hazards.init(
      [
        {
          id: 'tile_crumble_z1_1',
          kind: 'crumble',
          basePosition: new THREE.Vector3(0, 0.25, 8),
          size: new THREE.Vector3(2.4, 0.25, 1.8),
          axis: 'x',
          range: 0,
          speed: 0,
          phase: 0,
          radius: 1.2,
          warningDuration: 0.5,
          respawnDuration: 1.0,
          geometry: new THREE.BoxGeometry(2.4, 0.25, 1.8),
        },
      ],
      [],
      new THREE.MeshStandardMaterial()
    );

    expect(colliders.length).toBe(1);
    expect(colliders[0]!.enabled).toBe(true);

    // Stand player on top of crumble tile (top = 0.25 + 0.125 = 0.375)
    player.position.set(0, 0.38, 8);
    hazards.update(0.016, player);

    // Advance past warningDuration (0.5s)
    for (let i = 0; i < 35; i++) {
      hazards.update(0.016, player);
    }
    expect(colliders[0]!.enabled).toBe(false);

    // Advance past respawnDuration (1.0s)
    for (let i = 0; i < 70; i++) {
      hazards.update(0.016, player);
    }
    expect(colliders[0]!.enabled).toBe(true);
  });

  it('computes 2x income and speed bonuses for equipped Golden pets', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const pets = new PetFollower(store);

    // blocky_pup: +8% income, +4% speed -> Golden doubles to +16%, +8%
    store.addPet('blocky_pup', true);
    // spark_drone: +22% income, +8% speed
    store.addPet('spark_drone', false);

    expect(pets.getTotalIncomeBonus()).toBeCloseTo(0.16 + 0.22);
    expect(pets.getTotalSpeedBonus()).toBeCloseTo(0.08 + 0.08);
  });
});
