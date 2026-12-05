import * as THREE from 'three';
import { GOLDEN_PET_MULTIPLIER, PET_BY_ID } from '../data/petConfig';
import type { GameStore } from '../state/GameStore';

interface ActivePetOrbiter {
  uid: string;
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
}

export class PetFollower {
  readonly group = new THREE.Group();

  private petGeometries = new Map<string, THREE.BufferGeometry>();
  private paletteMaterial: THREE.MeshStandardMaterial | null = null;
  private goldenMaterial: THREE.MeshStandardMaterial;
  private orbiters: ActivePetOrbiter[] = [];
  private elapsed = 0;

  constructor(private store: GameStore) {
    this.group.name = 'player_pets_root';
    this.goldenMaterial = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      roughness: 0.35,
      metalness: 0.35,
      emissive: 0x713f12,
      emissiveIntensity: 0.35,
    });
  }

  init(
    petGeometries: Map<string, THREE.BufferGeometry>,
    paletteMaterial: THREE.MeshStandardMaterial
  ): void {
    this.petGeometries = petGeometries;
    this.paletteMaterial = paletteMaterial;
    this.syncEquippedPets(new THREE.Vector3(0, 1, 22.8));
  }

  getTotalIncomeBonus(): number {
    let total = 0;
    for (const pet of this.store.state.pets) {
      if (!pet.equipped) continue;
      const cfg = PET_BY_ID[pet.petId];
      if (!cfg) continue;
      total += cfg.incomeBonus * (pet.isGolden ? GOLDEN_PET_MULTIPLIER : 1);
    }
    return total;
  }

  getTotalSpeedBonus(): number {
    let total = 0;
    for (const pet of this.store.state.pets) {
      if (!pet.equipped) continue;
      const cfg = PET_BY_ID[pet.petId];
      if (!cfg) continue;
      total += cfg.speedBonus * (pet.isGolden ? GOLDEN_PET_MULTIPLIER : 1);
    }
    return total;
  }

  syncEquippedPets(anchorPos: THREE.Vector3): void {
    const equipped = this.store.state.pets.filter((p) => p.equipped);
    const activeIds = new Set(equipped.map((p) => p.uid));

    // Remove unequipped
    for (let i = this.orbiters.length - 1; i >= 0; i--) {
      const item = this.orbiters[i]!;
      if (!activeIds.has(item.uid)) {
        this.group.remove(item.mesh);
        this.orbiters.splice(i, 1);
      }
    }

    // Add missing equipped
    const existingIds = new Set(this.orbiters.map((o) => o.uid));
    for (const pet of equipped) {
      if (existingIds.has(pet.uid)) continue;
      const cfg = PET_BY_ID[pet.petId];
      const geo = (cfg ? this.petGeometries.get(cfg.meshName) : undefined) ?? new THREE.BoxGeometry(0.45, 0.45, 0.45);
      const mat = pet.isGolden ? this.goldenMaterial : (this.paletteMaterial ?? this.goldenMaterial);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      const startPos = anchorPos.clone().add(new THREE.Vector3(1.2, 1.8, 1.2));
      mesh.position.copy(startPos);
      this.group.add(mesh);

      this.orbiters.push({
        uid: pet.uid,
        mesh,
        position: startPos,
        velocity: new THREE.Vector3(),
      });
    }
  }

  update(dt: number, playerPos: THREE.Vector3, playerYaw: number): void {
    this.elapsed += dt;
    this.syncEquippedPets(playerPos);

    const count = this.orbiters.length;
    if (count === 0) return;

    const stiffness = 65;
    const damping = 13;

    for (let i = 0; i < count; i++) {
      const orb = this.orbiters[i]!;
      const spreadAngle = playerYaw + Math.PI * 0.75 + (i - (count - 1) * 0.5) * 0.85;
      const radius = 1.45;
      const targetX = playerPos.x - Math.sin(spreadAngle) * radius;
      const targetZ = playerPos.z - Math.cos(spreadAngle) * radius;
      const targetY = playerPos.y + 1.55 + Math.sin(this.elapsed * 3.2 + i * 1.4) * 0.22;

      const ax = (targetX - orb.position.x) * stiffness - orb.velocity.x * damping;
      const ay = (targetY - orb.position.y) * stiffness - orb.velocity.y * damping;
      const az = (targetZ - orb.position.z) * stiffness - orb.velocity.z * damping;

      orb.velocity.x += ax * dt;
      orb.velocity.y += ay * dt;
      orb.velocity.z += az * dt;

      orb.position.x += orb.velocity.x * dt;
      orb.position.y += orb.velocity.y * dt;
      orb.position.z += orb.velocity.z * dt;

      orb.mesh.position.copy(orb.position);
      orb.mesh.rotation.y = playerYaw + Math.sin(this.elapsed * 2 + i) * 0.25;
    }
  }

  forEachPetPosition(cb: (x: number, y: number, z: number) => void): void {
    for (const orb of this.orbiters) {
      cb(orb.position.x, orb.position.y, orb.position.z);
    }
  }
}
