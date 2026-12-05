import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import { RARITY_COLORS } from '../data/lootConfig';
import { PET_BY_ID, type PetVariant, VARIANT_MULTIPLIER } from '../data/petConfig';
import type { GameStore } from '../state/GameStore';

interface ActivePetOrbiter {
  uid: string;
  petId: string;
  variant: PetVariant;
  isFlying: boolean;
  hasRadar: boolean;
  baseScale: number;
  mesh: THREE.Mesh;
  auraRing: THREE.Mesh | null;
  radarArrow: THREE.Mesh | null;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  sitting: boolean;
  smokeTimer: number;
}

const FLYING_PET_IDS = new Set(['spark_drone', 'cyber_falcon', 'void_wyrm']);
const AURA_RING_GEO = new THREE.RingGeometry(0.32, 0.45, 16);
AURA_RING_GEO.rotateX(-Math.PI / 2);

const RADAR_ARROW_GEO = new THREE.ConeGeometry(0.14, 0.36, 4);
RADAR_ARROW_GEO.rotateX(-Math.PI * 0.5);

export class PetFollower {
  readonly group = new THREE.Group();
  private petGeometries = new Map<string, THREE.BufferGeometry>();
  private paletteMaterial: THREE.MeshStandardMaterial | null = null;
  private goldenMaterial: THREE.MeshStandardMaterial;
  private diamondMaterial: THREE.MeshStandardMaterial;
  private rainbowMaterial: THREE.MeshStandardMaterial;
  private auraMaterials = new Map<string, THREE.MeshBasicMaterial>();
  private radarMaterial = new THREE.MeshBasicMaterial({ color: 0x2fd6ff });
  private orbiters: ActivePetOrbiter[] = [];
  private prevPlayerPos = new THREE.Vector3(-38, 0.8, -4);
  private hasPrevPlayer = false;
  private elapsed = 0;

  constructor(private store: GameStore, private bus?: EventBus) {
    this.group.name = 'player_pets_root';
    this.goldenMaterial = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      roughness: 0.28,
      metalness: 0.65,
      emissive: 0x713f12,
      emissiveIntensity: 0.35,
    });
    this.diamondMaterial = new THREE.MeshStandardMaterial({
      color: 0xb8f3ff,
      roughness: 0.14,
      metalness: 0.25,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.28,
      transparent: true,
      opacity: 0.86,
      flatShading: true,
    });
    this.rainbowMaterial = new THREE.MeshStandardMaterial({
      color: 0xff4df0,
      roughness: 0.3,
      metalness: 0.25,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.22,
    });
  }

  init(
    petGeometries: Map<string, THREE.BufferGeometry>,
    paletteMaterial: THREE.MeshStandardMaterial
  ): void {
    this.petGeometries = petGeometries;
    this.paletteMaterial = paletteMaterial;
    this.syncEquippedPets(new THREE.Vector3(-38, 0.8, -4));
  }

  private getPetVariant(p: { isGolden: boolean; variant?: PetVariant }): PetVariant {
    if (p.variant) return p.variant;
    return p.isGolden ? 'golden' : 'normal';
  }

  getTotalIncomeBonus(): number {
    let total = 0;
    for (const pet of this.store.state.pets) {
      if (!pet.equipped) continue;
      const cfg = PET_BY_ID[pet.petId];
      if (!cfg) continue;
      const mult = VARIANT_MULTIPLIER[this.getPetVariant(pet)] ?? 1;
      total += cfg.incomeBonus * mult;
    }
    return total;
  }

  getTotalSpeedBonus(): number {
    let total = 0;
    for (const pet of this.store.state.pets) {
      if (!pet.equipped) continue;
      const cfg = PET_BY_ID[pet.petId];
      if (!cfg) continue;
      const mult = VARIANT_MULTIPLIER[this.getPetVariant(pet)] ?? 1;
      total += cfg.speedBonus * mult;
    }
    return total;
  }

  getCoinMagnetBonus(): number {
    let total = 0;
    for (const pet of this.store.state.pets) {
      if (!pet.equipped) continue;
      const cfg = PET_BY_ID[pet.petId];
      if (cfg?.magnetBonus) total += cfg.magnetBonus;
    }
    return total;
  }

  getJumpBonus(): number {
    let total = 0;
    for (const pet of this.store.state.pets) {
      if (!pet.equipped) continue;
      const cfg = PET_BY_ID[pet.petId];
      if (cfg?.jumpBonus) total += cfg.jumpBonus;
    }
    return total;
  }

  getCarryBonus(): number {
    let total = 0;
    for (const pet of this.store.state.pets) {
      if (!pet.equipped) continue;
      const cfg = PET_BY_ID[pet.petId];
      if (cfg?.carryBonus) total += cfg.carryBonus;
    }
    return total;
  }

  getWardenStealthMultiplier(): number {
    let reduction = 0;
    for (const pet of this.store.state.pets) {
      if (!pet.equipped) continue;
      const cfg = PET_BY_ID[pet.petId];
      if (cfg?.wardenStealth) reduction += cfg.wardenStealth;
    }
    return Math.max(0.5, 1.0 - reduction);
  }

  syncEquippedPets(anchorPos: THREE.Vector3): void {
    const equipped = this.store.state.pets.filter((p) => p.equipped);
    const activeIds = new Set(equipped.map((p) => p.uid));

    for (let i = this.orbiters.length - 1; i >= 0; i--) {
      const item = this.orbiters[i]!;
      if (!activeIds.has(item.uid)) {
        this.group.remove(item.mesh);
        if (item.auraRing) this.group.remove(item.auraRing);
        if (item.radarArrow) this.group.remove(item.radarArrow);
        this.orbiters.splice(i, 1);
      }
    }

    const existingIds = new Set(this.orbiters.map((o) => o.uid));
    for (const pet of equipped) {
      if (existingIds.has(pet.uid)) continue;
      const cfg = PET_BY_ID[pet.petId];
      const variant = this.getPetVariant(pet);
      const geo = (cfg ? this.petGeometries.get(cfg.meshName) : undefined) ?? new THREE.BoxGeometry(0.45, 0.45, 0.45);
      const mat =
        variant === 'golden'
          ? this.goldenMaterial
          : variant === 'diamond'
            ? this.diamondMaterial
            : variant === 'rainbow'
              ? this.rainbowMaterial
              : (this.paletteMaterial ?? this.goldenMaterial);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      const startPos = anchorPos.clone().add(new THREE.Vector3(1.2, 0.5, 1.2));
      mesh.position.copy(startPos);
      this.group.add(mesh);

      let auraRing: THREE.Mesh | null = null;
      if (cfg && (cfg.rarity === 'legendary' || cfg.rarity === 'mythic')) {
        const hex = RARITY_COLORS[cfg.rarity];
        let auraMat = this.auraMaterials.get(hex);
        if (!auraMat) {
          auraMat = new THREE.MeshBasicMaterial({
            color: hex,
            transparent: true,
            opacity: 0.55,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          this.auraMaterials.set(hex, auraMat);
        }
        auraRing = new THREE.Mesh(AURA_RING_GEO, auraMat);
        auraRing.position.set(startPos.x, 0.03, startPos.z);
        this.group.add(auraRing);
      }

      let radarArrow: THREE.Mesh | null = null;
      const hasRadar = Boolean(cfg?.relicRadar);
      if (hasRadar) {
        radarArrow = new THREE.Mesh(RADAR_ARROW_GEO, this.radarMaterial);
        radarArrow.position.set(startPos.x, startPos.y + 0.52, startPos.z);
        this.group.add(radarArrow);
      }

      this.orbiters.push({
        uid: pet.uid,
        petId: pet.petId,
        variant,
        isFlying: FLYING_PET_IDS.has(pet.petId),
        hasRadar,
        baseScale: variant === 'normal' ? 1.0 : 1.06,
        mesh,
        auraRing,
        radarArrow,
        position: startPos,
        velocity: new THREE.Vector3(),
        yaw: 0,
        sitting: true,
        smokeTimer: 2.0,
      });
    }
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    nearestRelicPos?: THREE.Vector3 | null
  ): void {
    this.elapsed += dt;
    this.rainbowMaterial.color.setHSL((this.elapsed * 0.35) % 1, 0.82, 0.58);
    this.syncEquippedPets(playerPos);

    if (!this.hasPrevPlayer) {
      this.prevPlayerPos.copy(playerPos);
      this.hasPrevPlayer = true;
    }
    const playerMoveDist = Math.hypot(
      playerPos.x - this.prevPlayerPos.x,
      playerPos.z - this.prevPlayerPos.z
    );
    const playerMoving = dt > 0 && playerMoveDist / dt > 0.35;
    this.prevPlayerPos.copy(playerPos);

    const count = this.orbiters.length;
    if (count === 0) return;

    // Facing forward (-sin(yaw), -cos(yaw)); right is (cos(yaw), -sin(yaw))
    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);

    const stiffness = 62;
    const damping = 14;

    for (let i = 0; i < count; i++) {
      const orb = this.orbiters[i]!;
      const backDist = 1.65 + Math.floor(i / 2) * 1.1;
      const sideSign = count === 1 ? 0.9 : i % 2 === 0 ? 1 : -1;
      const sideDist = sideSign * 1.05;

      const targetX = playerPos.x - fwdX * backDist + rightX * sideDist;
      const targetZ = playerPos.z - fwdZ * backDist + rightZ * sideDist;

      const ax = (targetX - orb.position.x) * stiffness - orb.velocity.x * damping;
      const az = (targetZ - orb.position.z) * stiffness - orb.velocity.z * damping;

      orb.velocity.x += ax * dt;
      orb.velocity.z += az * dt;
      orb.position.x += orb.velocity.x * dt;
      orb.position.z += orb.velocity.z * dt;

      const petSpeed = Math.hypot(orb.velocity.x, orb.velocity.z);
      const isFollowing = playerMoving || petSpeed > 0.45;
      orb.sitting = !orb.isFlying && !isFollowing;

      const groundY = Math.max(0, playerPos.y);
      const targetY = orb.isFlying
        ? groundY + 1.25 + Math.sin(this.elapsed * 3.1 + i * 1.3) * 0.16
        : isFollowing
          ? groundY + 0.42 + Math.abs(Math.sin(this.elapsed * 9.5 + i * 0.9)) * 0.28
          : groundY + 0.34;
      orb.position.y = THREE.MathUtils.lerp(orb.position.y, targetY, Math.min(1, 12 * dt));

      // Face movement direction while trailing, then smoothly face forward on sit
      const desiredYaw =
        petSpeed > 0.35 ? Math.atan2(-orb.velocity.x, -orb.velocity.z) : playerYaw;
      let diff = desiredYaw - orb.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      orb.yaw += diff * Math.min(1, 10 * dt);

      orb.mesh.position.copy(orb.position);
      orb.mesh.rotation.set(0, orb.yaw, 0);
      orb.mesh.scale.setScalar(orb.baseScale);

      // Distinct idle/personality animations per pet
      if (orb.petId === 'blocky_pup') {
        orb.mesh.rotation.z = Math.sin(this.elapsed * 10 + i) * (orb.sitting ? 0.11 : 0.05);
      } else if (orb.petId === 'mint_kitty') {
        const twitch = Math.sin(this.elapsed * 2.4) > 0.9 ? Math.sin(this.elapsed * 36) * 0.14 : 0;
        orb.mesh.rotation.z = twitch;
      } else if (orb.petId === 'spark_drone') {
        orb.mesh.rotation.y = this.elapsed * 1.6 + i;
      } else if (orb.petId === 'cyber_falcon') {
        const flap = Math.sin(this.elapsed * 8.5 + i) * 0.1;
        orb.mesh.scale.set(orb.baseScale * (1 + flap), orb.baseScale * (1 - flap * 0.8), orb.baseScale);
      } else if (orb.petId === 'ember_drake') {
        const breath = 1 + Math.sin(this.elapsed * 3.2) * 0.05;
        orb.mesh.scale.setScalar(orb.baseScale * breath);
        orb.smokeTimer -= dt;
        if (orb.smokeTimer <= 0) {
          orb.smokeTimer = 3.2;
          this.bus?.emit('PARTICLE_BURST', {
            color: 0xfb923c,
            count: 2,
            position: { x: orb.position.x, y: orb.position.y + 0.35, z: orb.position.z },
          });
        }
      } else if (orb.petId === 'void_wyrm') {
        orb.mesh.rotation.x = Math.sin(this.elapsed * 3.2) * 0.16;
        orb.mesh.rotation.z = Math.cos(this.elapsed * 2.6) * 0.14;
      } else if (orb.petId === 'glitch_hydra') {
        orb.mesh.rotation.y = orb.yaw + Math.sin(this.elapsed * 2.3 + i) * 0.34;
      }

      if (orb.variant === 'golden' && Math.sin(this.elapsed * 3.7 + i * 2.1) > 0.985) {
        this.bus?.emit('PARTICLE_BURST', {
          color: 0xfde047,
          count: 1,
          position: { x: orb.position.x, y: orb.position.y + 0.3, z: orb.position.z },
        });
      }

      if (orb.auraRing) {
        orb.auraRing.position.set(orb.position.x, groundY + 0.03, orb.position.z);
        const pulse = 0.94 + Math.sin(this.elapsed * 2.4 + i) * 0.06;
        orb.auraRing.scale.setScalar(pulse);
      }

      if (orb.radarArrow) {
        if (nearestRelicPos) {
          orb.radarArrow.visible = true;
          orb.radarArrow.position.set(orb.position.x, orb.position.y + 0.56, orb.position.z);
          orb.radarArrow.rotation.y = Math.atan2(
            -(nearestRelicPos.x - orb.position.x),
            -(nearestRelicPos.z - orb.position.z)
          );
        } else {
          orb.radarArrow.visible = false;
        }
      }
    }
  }

  forEachPetPosition(cb: (x: number, y: number, z: number) => void): void {
    for (const orb of this.orbiters) {
      cb(orb.position.x, orb.position.y, orb.position.z);
    }
  }

  getDebugState(): Array<{ petId: string; variant: PetVariant; sitting: boolean; hasAura: boolean }> {
    return this.orbiters.map((o) => ({
      petId: o.petId,
      variant: o.variant,
      sitting: o.sitting,
      hasAura: o.auraRing !== null,
    }));
  }
}
