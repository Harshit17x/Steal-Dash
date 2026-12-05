import * as THREE from 'three';
import type { AudioManager } from '../core/AudioManager';
import type { EventBus, HeldLoot } from '../core/EventBus';
import type { InputSnapshot } from '../core/InputManager';
import { DEFAULT_STEP_UP, resolveCapsuleAABBs, type AABB, type CapsuleCollider } from '../core/Physics';
import { COSMETIC_BY_ID } from '../data/cosmeticConfig';
import { getCarryUpgradeFromPads } from '../data/tycoonConfig';
import type { GameStore } from '../state/GameStore';

export const PLAYER_BASE_SPEED = 9.4;
const GRAVITY = 30.0;
const JUMP_VELOCITY = 11.8;
const COYOTE_TIME = 0.12;
const JUMP_BUFFER_TIME = 0.12;
/** Extra gravity while falling: snappy arcs instead of a floaty moon jump. Skipped after launch pads so their tuned trajectories land where designed. */
const FALL_GRAVITY_MULT = 1.5;
/** Extra gravity when jump is released early on the way up (variable jump height). */
const JUMP_CUT_GRAVITY_MULT = 2.2;
const MAX_FALL_SPEED = 36;
/** How far below the feet the ground can be and still keep the player glued to it (stairs, ramps). */
const GROUND_SNAP = 0.3;
/** Arms raised overhead (shoulder pivot) while carrying loot. */
const CARRY_ARM_ANGLE = 2.75;
const RESPAWN_DELAY = 0.8;
/** Walk phase scale matched to 0.72m leg * 0.75 rad swing so feet do not slide at base speed. */
const WALK_OMEGA_SCALE = 1.85;
const RAINBOW_TRAIL_COLORS = [0xff3b4e, 0xffc531, 0x3ddc5f, 0x2fa4ff, 0xa35bff, 0xff3d9a];

export type FaceExpression = 'happy' | 'determined' | 'panic' | 'wink';

const FACE_CELL: Record<FaceExpression, [number, number]> = {
  happy: [0, 0],
  determined: [1, 0],
  panic: [0, 1],
  wink: [1, 1],
};

const OUTLINE_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0x1d2433,
  side: THREE.BackSide,
});

export function computeEffectiveSpeed(
  baseSpeed: number,
  petSpeedBonus: number,
  lootWeight: number,
  carryUpgrade: number
): number {
  const carryFactor = Math.max(0.45, 1 - lootWeight * (1 - carryUpgrade));
  return baseSpeed * (1 + petSpeedBonus) * carryFactor;
}

function applyVertexTint(geo: THREE.BufferGeometry, hexColor: number): void {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  if (!pos || !uv) return;

  const tint = new THREE.Color(hexColor);
  let colorAttr = geo.attributes.color as THREE.BufferAttribute | undefined;
  if (!colorAttr || colorAttr.count !== pos.count) {
    colorAttr = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    geo.setAttribute('color', colorAttr);
  }

  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    // WHITE7 swatch at (col=0, row=7): u in [0, 0.125], glTF v in [0.875, 1.0]
    const isTintableCloth = u < 0.125 && v > 0.875;
    if (isTintableCloth) {
      colorAttr.setXYZ(i, tint.r, tint.g, tint.b);
    } else {
      colorAttr.setXYZ(i, 1, 1, 1);
    }
  }
  colorAttr.needsUpdate = true;
}

export class PlayerController {
  readonly group = new THREE.Group();
  readonly visualRig = new THREE.Group();
  readonly position = new THREE.Vector3(0, 0.8, 22.8);
  readonly velocity = new THREE.Vector3();
  /** Simulation position at the start of the last fixed tick, for render interpolation. */
  private readonly prevPosition = new THREE.Vector3(0, 0.8, 22.8);
  private launched = false;

  private spawnPoint = new THREE.Vector3(0, 0.8, 22.8);
  private yaw = 0;
  private grounded = false;
  private wasGrounded = false;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private walkPhase = 0;
  private idleTime = 0;
  private stepBounceY = 0;
  private victoryHopTimer = 0;
  private happyFaceTimer = 0;
  private emoteTimer = 0;
  private spawnPopTimer = 0;
  private sweatTimer = 0;
  private trailTimer = 0;
  private rainbowTrailIdx = 0;

  private squashY = 1.0;
  private squashVelY = 0;

  private respawning = false;
  private respawnTimer = 0;
  private invulnTimer = 0;
  private cloakActive = false;
  private dashSpeedBoost = 1.0;
  private grappling = false;
  private grappleStart = new THREE.Vector3();
  private grappleTarget = new THREE.Vector3();
  private grappleElapsed = 0;
  private grappleDuration = 0.45;

  private torso: THREE.Mesh | null = null;
  private torsoBaseY = 1.07;
  private head: THREE.Mesh | null = null;
  private armL: THREE.Mesh | null = null;
  private armR: THREE.Mesh | null = null;
  private legL: THREE.Mesh | null = null;
  private legR: THREE.Mesh | null = null;
  private backpack: THREE.Mesh | null = null;
  private hatMesh: THREE.Mesh | null = null;
  private faceQuad: THREE.Mesh | null = null;
  private currentExpression: FaceExpression = 'happy';

  private heldMesh: THREE.Mesh | null = null;
  private outlineMeshes: THREE.Mesh[] = [];
  private shirtMeshes: THREE.Mesh[] = [];
  private pantsMeshes: THREE.Mesh[] = [];
  private nonTintMeshes: THREE.Mesh[] = [];
  private shirtMat: THREE.MeshStandardMaterial | null = null;
  private pantsMat: THREE.MeshStandardMaterial | null = null;
  private paletteMaterial: THREE.MeshStandardMaterial | null = null;
  private hatGeometries = new Map<string, THREE.BufferGeometry>();
  private appliedShirtId = '';
  private appliedPantsId = '';
  private appliedHatId = '';
  private cloakMaterial: THREE.MeshStandardMaterial;

  private petSpeedBonusProvider: () => number = () => 0;

  constructor(
    private store: GameStore,
    private bus: EventBus,
    private audio?: AudioManager
  ) {
    this.group.name = 'player_root';
    this.group.add(this.visualRig);

    this.cloakMaterial = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.75,
      metalness: 0,
      transparent: true,
      opacity: 0.34,
    });

    this.bus.on('LOOT_PLACED', () => {
      this.victoryHopTimer = 0.42;
      this.happyFaceTimer = 1.8;
    });
    this.store.subscribe(() => this.syncCosmetics());
  }

  setPetSpeedBonusProvider(fn: () => number): void {
    this.petSpeedBonusProvider = fn;
  }

  initVisuals(
    parts: Map<string, THREE.Mesh>,
    relicGeometries: Map<string, THREE.BufferGeometry>,
    paletteMaterial: THREE.MeshStandardMaterial,
    spawn: THREE.Vector3,
    facesTexture?: THREE.Texture,
    hatParts?: Map<string, THREE.BufferGeometry>
  ): void {
    this.paletteMaterial = paletteMaterial;
    this.shirtMat = paletteMaterial.clone();
    this.shirtMat.vertexColors = true;
    this.pantsMat = paletteMaterial.clone();
    this.pantsMat.vertexColors = true;

    this.hatGeometries = hatParts ?? new Map();
    this.spawnPoint.copy(spawn);
    this.position.copy(spawn);
    this.group.position.copy(spawn);

    this.visualRig.clear();
    this.outlineMeshes = [];
    this.shirtMeshes = [];
    this.pantsMeshes = [];
    this.nonTintMeshes = [];
    this.appliedShirtId = '';
    this.appliedPantsId = '';
    this.appliedHatId = '';

    const attachOutline = (parent: THREE.Mesh, scale = 1.08) => {
      const outline = new THREE.Mesh(parent.geometry, OUTLINE_MATERIAL);
      outline.scale.setScalar(scale);
      outline.castShadow = false;
      outline.receiveShadow = false;
      parent.add(outline);
      this.outlineMeshes.push(outline);
    };

    for (const [name, mesh] of parts.entries()) {
      const clone = new THREE.Mesh(mesh.geometry.clone(), paletteMaterial);
      clone.position.copy(mesh.position);
      clone.castShadow = true;
      clone.name = name;

      if (name === 'player_torso') {
        clone.material = this.shirtMat;
        this.torso = clone;
        this.torsoBaseY = clone.position.y;
        this.shirtMeshes.push(clone);
        attachOutline(clone, 1.07);
        this.visualRig.add(clone);
      } else if (name === 'player_arm_l' || name === 'player_arm_r') {
        clone.material = this.shirtMat;
        if (name === 'player_arm_l') this.armL = clone;
        else this.armR = clone;
        this.shirtMeshes.push(clone);
        attachOutline(clone, 1.08);
        this.visualRig.add(clone);
      } else if (name === 'player_leg_l' || name === 'player_leg_r') {
        clone.material = this.pantsMat;
        if (name === 'player_leg_l') this.legL = clone;
        else this.legR = clone;
        this.pantsMeshes.push(clone);
        attachOutline(clone, 1.08);
        this.visualRig.add(clone);
      } else if (name === 'player_head') {
        this.head = clone;
        this.nonTintMeshes.push(clone);
        attachOutline(clone, 1.07);

        if (facesTexture) {
          const faceGeo = new THREE.PlaneGeometry(0.38, 0.34);
          const faceMat = new THREE.MeshBasicMaterial({
            map: facesTexture,
            transparent: true,
            alphaTest: 0.1,
            depthWrite: false,
          });
          this.faceQuad = new THREE.Mesh(faceGeo, faceMat);
          this.faceQuad.position.set(0, -0.01, -0.244);
          this.faceQuad.rotation.y = Math.PI;
          clone.add(this.faceQuad);
          this.setFaceExpression('happy');
        }

        const hatGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
        this.hatMesh = new THREE.Mesh(hatGeo, paletteMaterial);
        this.hatMesh.position.set(0, 0.215, 0);
        this.hatMesh.castShadow = true;
        this.nonTintMeshes.push(this.hatMesh);
        clone.add(this.hatMesh);

        this.visualRig.add(clone);
      } else if (name === 'player_backpack') {
        this.backpack = clone;
        this.nonTintMeshes.push(clone);
        this.visualRig.add(clone);
      } else {
        this.nonTintMeshes.push(clone);
        this.visualRig.add(clone);
      }
    }

    this.prevPosition.copy(spawn);

    const fallbackGeo = relicGeometries.values().next().value ?? new THREE.BoxGeometry(0.5, 0.5, 0.5);
    this.heldMesh = new THREE.Mesh(fallbackGeo, paletteMaterial);
    this.heldMesh.position.set(0, 2.38, -0.1);
    this.heldMesh.castShadow = true;
    this.heldMesh.visible = false;
    this.visualRig.add(this.heldMesh);

    this.syncCosmetics();
  }

  private syncCosmetics(): void {
    const cos = this.store.state.cosmetics;
    if (!cos) return;

    if (cos.shirtId !== this.appliedShirtId) {
      this.appliedShirtId = cos.shirtId;
      const hex = COSMETIC_BY_ID[cos.shirtId]?.hexColor ?? 0x26b4ff;
      for (const m of this.shirtMeshes) {
        applyVertexTint(m.geometry, hex);
      }
    }

    if (cos.pantsId !== this.appliedPantsId) {
      this.appliedPantsId = cos.pantsId;
      const hex = COSMETIC_BY_ID[cos.pantsId]?.hexColor ?? 0x2549a8;
      for (const m of this.pantsMeshes) {
        applyVertexTint(m.geometry, hex);
      }
    }

    if (this.hatMesh && cos.hatId !== this.appliedHatId) {
      this.appliedHatId = cos.hatId;
      const meshName = COSMETIC_BY_ID[cos.hatId]?.meshName;
      const geo = meshName ? this.hatGeometries.get(meshName) : undefined;
      if (geo) {
        this.hatMesh.geometry = geo;
        this.hatMesh.visible = true;
      } else {
        this.hatMesh.visible = false;
      }
    }
  }

  setFaceExpression(expr: FaceExpression): void {
    if (!this.faceQuad || this.currentExpression === expr) return;
    this.applyFaceCell(expr);
  }

  private applyFaceCell(expr: FaceExpression): void {
    if (!this.faceQuad) return;
    this.currentExpression = expr;
    const [col, row] = FACE_CELL[expr];
    const u0 = col * 0.5;
    const u1 = u0 + 0.5;
    const v0 = row * 0.5;
    const v1 = v0 + 0.5;
    const uv = this.faceQuad.geometry.attributes.uv as THREE.BufferAttribute;
    uv.setXY(0, u0, v0);
    uv.setXY(1, u1, v0);
    uv.setXY(2, u0, v1);
    uv.setXY(3, u1, v1);
    uv.needsUpdate = true;
  }

  syncHeldVisual(relicGeometries: Map<string, THREE.BufferGeometry>): void {
    if (!this.heldMesh) return;
    const held = this.store.heldLoot;
    if (!held) {
      this.heldMesh.visible = false;
      return;
    }
    const geo = relicGeometries.get(held.meshName);
    if (geo && this.heldMesh.geometry !== geo) {
      this.heldMesh.geometry = geo;
    }
    this.heldMesh.visible = true;
  }

  getCapsule(): CapsuleCollider {
    return {
      x: this.position.x,
      y: this.position.y,
      z: this.position.z,
      radius: 0.42,
      height: 1.85,
    };
  }

  getDebugState(): Record<string, unknown> {
    return {
      pos: this.position.toArray(),
      vel: this.velocity.toArray(),
      grounded: this.grounded,
      coyote: this.coyoteTimer,
      jumpBuffer: this.jumpBufferTimer,
      respawning: this.respawning,
      grappling: this.grappling,
      expression: this.currentExpression,
    };
  }

  getYaw(): number {
    return this.yaw;
  }

  isCloaked(): boolean {
    return this.cloakActive;
  }

  isInvulnerable(): boolean {
    return this.invulnTimer > 0 || this.respawning;
  }

  isRespawning(): boolean {
    return this.respawning;
  }

  triggerEmote(): void {
    if (this.respawning || this.emoteTimer > 0) return;
    this.emoteTimer = 1.5;
  }

  setCloakActive(active: boolean): void {
    if (this.cloakActive === active) return;
    this.cloakActive = active;
    for (const m of this.shirtMeshes) {
      m.material = active ? this.cloakMaterial : (this.shirtMat ?? this.paletteMaterial!);
    }
    for (const m of this.pantsMeshes) {
      m.material = active ? this.cloakMaterial : (this.pantsMat ?? this.paletteMaterial!);
    }
    for (const m of this.nonTintMeshes) {
      m.material = active ? this.cloakMaterial : (this.paletteMaterial ?? this.cloakMaterial);
    }
    for (const o of this.outlineMeshes) {
      o.visible = !active;
    }
  }

  setDashBoost(multiplier: number): void {
    this.dashSpeedBoost = multiplier;
  }

  applyDashImpulse(speed: number): void {
    const dirX = -Math.sin(this.yaw);
    const dirZ = -Math.cos(this.yaw);
    this.velocity.x = dirX * speed;
    this.velocity.z = dirZ * speed;
  }

  startGrapple(target: THREE.Vector3, duration: number): void {
    this.grappling = true;
    this.grappleStart.copy(this.position);
    this.grappleTarget.set(target.x, Math.max(0.5, target.y - 1.2), target.z);
    this.grappleElapsed = 0;
    this.grappleDuration = duration;
    this.velocity.set(0, 0, 0);
  }

  applyLaunch(velY: number, velZ: number): void {
    this.grounded = false;
    this.coyoteTimer = 0;
    this.velocity.y = velY;
    this.velocity.z = velZ;
    this.launched = true;
    this.squashY = 1.28;
    this.audio?.playJump();
  }

  triggerCaught(reason: 'laser' | 'saw' | 'warden' | 'fall', keepLootPending = false): HeldLoot | null {
    if (this.respawning) return null;
    const dropped = this.store.heldLoot;
    if (!keepLootPending) {
      this.store.heldLoot = null;
    }
    this.respawning = true;
    this.respawnTimer = RESPAWN_DELAY;
    this.grappling = false;
    this.emoteTimer = 0;
    this.velocity.set(0, 0, 0);
    this.bus.emit('PARTICLE_BURST', {
      color: 0xffc531,
      count: 16,
      position: { x: this.position.x, y: this.position.y + 1.0, z: this.position.z },
    });
    this.bus.emit('PLAYER_CAUGHT', {
      reason,
      droppedLoot: dropped,
      position: { x: this.position.x, y: this.position.y, z: this.position.z },
    });
    return dropped;
  }

  completeRespawn(savedLoot = false): void {
    this.respawning = false;
    this.respawnTimer = 0;
    this.invulnTimer = 1.1;
    this.spawnPopTimer = 0.32;
    this.position.copy(this.spawnPoint);
    this.prevPosition.copy(this.spawnPoint);
    this.velocity.set(0, 0, 0);
    this.launched = false;
    this.visualRig.scale.set(1, 1, 1);
    this.group.position.copy(this.position);
    this.bus.emit('PLAYER_RESPAWNED', { savedLoot });
  }

  /** Blend between the last two fixed-step positions so motion is smooth on 90/120/144 Hz screens. */
  applyRenderInterpolation(alpha: number): void {
    if (this.respawning) return;
    const a = Math.max(0, Math.min(1, alpha));
    this.group.position.lerpVectors(this.prevPosition, this.position, a);
  }

  update(dt: number, input: InputSnapshot, cameraYaw: number, colliders: readonly AABB[]): void {
    this.prevPosition.copy(this.position);
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }

    if (this.respawning) {
      this.respawnTimer -= dt;
      // Caught animation: spin + shrink to 0
      this.visualRig.rotation.y += dt * 18;
      const shrink = Math.max(0.01, this.respawnTimer / RESPAWN_DELAY);
      this.visualRig.scale.setScalar(shrink);
      this.setFaceExpression('panic');
      if (this.respawnTimer <= 0) {
        this.completeRespawn(false);
      }
      return;
    }

    if (input.emotePressed) {
      this.triggerEmote();
    }

    // Grapple flight overrides standard physics briefly
    if (this.grappling) {
      this.grappleElapsed += dt;
      const t = Math.min(1, this.grappleElapsed / this.grappleDuration);
      const ease = 1 - Math.pow(1 - t, 2);
      this.position.lerpVectors(this.grappleStart, this.grappleTarget, ease);
      this.position.y += Math.sin(t * Math.PI) * 1.4;
      if (t >= 1) {
        this.grappling = false;
        this.velocity.y = 2.0;
      }
      this.group.position.copy(this.position);
      this.updateVisuals(dt, 0);
      return;
    }

    // Coyote time + Jump buffer
    if (this.grounded) {
      this.coyoteTimer = COYOTE_TIME;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (input.jumpPressed) {
      this.jumpBufferTimer = JUMP_BUFFER_TIME;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    // Effective speed with Carry-Weight formula
    const lootWeight = this.store.heldLoot?.weight ?? 0;
    const carryUpgrade = getCarryUpgradeFromPads(this.store.state.unlockedPads);
    const petSpeedBonus = this.petSpeedBonusProvider();
    const maxSpeed =
      computeEffectiveSpeed(PLAYER_BASE_SPEED, petSpeedBonus, lootWeight, carryUpgrade) *
      this.dashSpeedBoost;

    // Transform input relative to camera yaw
    const sinY = Math.sin(cameraYaw);
    const cosY = Math.cos(cameraYaw);
    const moveWorldX = input.moveX * cosY + input.moveZ * sinY;
    const moveWorldZ = -input.moveX * sinY + input.moveZ * cosY;
    const inputLen = Math.hypot(moveWorldX, moveWorldZ);

    const accel = this.grounded ? 55 : 28;
    const decel = this.grounded ? 42 : 10;

    if (inputLen > 0.05) {
      this.emoteTimer = 0; // moving cancels emote cleanly
      const targetVx = moveWorldX * maxSpeed;
      const targetVz = moveWorldZ * maxSpeed;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, Math.min(1, accel * dt * 0.22));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, Math.min(1, accel * dt * 0.22));

      const targetYaw = Math.atan2(-moveWorldX, -moveWorldZ);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, 16 * dt);
    } else if (this.dashSpeedBoost <= 1.05) {
      const factor = Math.max(0, 1 - decel * dt * 0.25);
      this.velocity.x *= factor;
      this.velocity.z *= factor;
    }

    // Execute buffered/coyote jump
    if (this.coyoteTimer > 0 && this.jumpBufferTimer > 0) {
      this.velocity.y = JUMP_VELOCITY;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.emoteTimer = 0;
      this.squashY = 1.24;
      this.audio?.playJump();
      this.bus.emit('PARTICLE_BURST', {
        color: 0xe2e8f0,
        count: 5,
        position: { x: this.position.x, y: this.position.y + 0.08, z: this.position.z },
      });
    }

    // Gravity: heavier on the way down, and a jump cut when the button is released early
    let gravityMult = 1.0;
    if (this.velocity.y < 0) {
      if (!this.launched) gravityMult = FALL_GRAVITY_MULT;
    } else if (!input.jumpHeld && this.velocity.y > 2.0 && !this.launched) {
      gravityMult = JUMP_CUT_GRAVITY_MULT;
    }
    this.velocity.y -= GRAVITY * gravityMult * dt;
    this.velocity.y = Math.max(-MAX_FALL_SPEED, this.velocity.y);

    // Integrate & resolve AABB collisions
    const startX = this.position.x;
    const startY = this.position.y;
    const startZ = this.position.z;
    const preImpactVy = this.velocity.y;
    this.position.x += this.velocity.x * dt;
    this.position.y += this.velocity.y * dt;
    this.position.z += this.velocity.z * dt;

    const snapDown = this.grounded && this.velocity.y <= 0 ? GROUND_SNAP : 0.04;
    const result = resolveCapsuleAABBs(this.getCapsule(), this.velocity.y, colliders, DEFAULT_STEP_UP, {
      prevY: startY,
      snapDown,
    });
    this.position.set(result.x, result.y, result.z);
    this.wasGrounded = this.grounded;
    this.grounded = result.grounded;
    if (this.grounded) this.launched = false;

    if (result.hitWall && dt > 0) {
      const actualVx = (result.x - startX) / dt;
      const actualVz = (result.z - startZ) / dt;
      if (Math.abs(actualVx) < Math.abs(this.velocity.x)) this.velocity.x = actualVx;
      if (Math.abs(actualVz) < Math.abs(this.velocity.z)) this.velocity.z = actualVz;
    }

    if (this.grounded && preImpactVy < 0) {
      if (!this.wasGrounded && preImpactVy < -4.5) {
        this.squashY = 0.75;
        this.audio?.playLand();
        this.bus.emit('PARTICLE_BURST', {
          color: 0xe2e8f0,
          count: 8,
          position: { x: this.position.x, y: this.position.y + 0.08, z: this.position.z },
        });
      }
      this.velocity.y = 0;
    }
    if (result.hitCeiling && this.velocity.y > 0) {
      this.velocity.y = 0;
    }

    // Fall out-of-bounds recovery
    if (this.position.y < -8) {
      this.triggerCaught('fall');
      return;
    }

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.updateVisuals(dt, horizSpeed);
  }

  private updateVisuals(dt: number, horizSpeed: number): void {
    this.idleTime += dt;
    if (this.victoryHopTimer > 0) this.victoryHopTimer = Math.max(0, this.victoryHopTimer - dt);
    if (this.happyFaceTimer > 0) this.happyFaceTimer = Math.max(0, this.happyFaceTimer - dt);
    if (this.emoteTimer > 0) this.emoteTimer = Math.max(0, this.emoteTimer - dt);
    if (this.spawnPopTimer > 0) this.spawnPopTimer = Math.max(0, this.spawnPopTimer - dt);

    // Spring-damped squash & stretch back to 1.0
    const k = 180;
    const damp = 18;
    const force = (1.0 - this.squashY) * k - this.squashVelY * damp;
    this.squashVelY += force * dt;
    this.squashY += this.squashVelY * dt;
    const xzScale = 1 / Math.sqrt(Math.max(0.55, this.squashY));

    let popScale = 1.0;
    if (this.spawnPopTimer > 0) {
      const p = 1 - this.spawnPopTimer / 0.32;
      popScale = p < 0.7 ? 0.15 + (p / 0.7) * 0.97 : 1.12 - ((p - 0.7) / 0.3) * 0.12;
    }

    this.visualRig.scale.set(xzScale * popScale, this.squashY * popScale, xzScale * popScale);
    this.visualRig.rotation.y = this.yaw;

    const lootWeight = this.store.heldLoot?.weight ?? 0;
    const speedRatio = Math.min(1, horizSpeed / PLAYER_BASE_SPEED);

    // Backpack bulge when carrying loot
    if (this.backpack) {
      const targetS = lootWeight > 0 ? 1.32 + lootWeight * 0.35 : 0.92;
      const cur = this.backpack.scale.x;
      const next = THREE.MathUtils.lerp(cur, targetS, Math.min(1, 12 * dt));
      this.backpack.scale.set(next, next, next * 1.12);
    }

    // Sweat drops on heavy carry
    if (lootWeight >= 0.4 && horizSpeed > 1.0) {
      this.sweatTimer += dt;
      if (this.sweatTimer >= 0.65) {
        this.sweatTimer = 0;
        this.bus.emit('PARTICLE_BURST', {
          color: 0x36e3ff,
          count: 2,
          position: { x: this.position.x, y: this.position.y + 1.75, z: this.position.z },
        });
      }
    } else {
      this.sweatTimer = 0;
    }

    // Cosmetic run trail particles
    const trailId = this.store.state.cosmetics?.trailId ?? 'trail_none';
    const trailColor = COSMETIC_BY_ID[trailId]?.trailColor ?? null;
    if (trailColor && this.grounded && horizSpeed > 2.5) {
      this.trailTimer += dt;
      if (this.trailTimer >= 0.11) {
        this.trailTimer = 0;
        const hex =
          trailColor === 'rainbow'
            ? RAINBOW_TRAIL_COLORS[this.rainbowTrailIdx++ % RAINBOW_TRAIL_COLORS.length]!
            : trailColor;
        this.bus.emit('PARTICLE_BURST', {
          color: hex,
          count: 2,
          position: { x: this.position.x, y: this.position.y + 0.12, z: this.position.z },
        });
      }
    }

    // Face expression selection
    if (this.store.wardenState === 'CHASE' || this.store.wardenState === 'ALERT') {
      this.setFaceExpression('panic');
    } else if (this.emoteTimer > 0) {
      this.setFaceExpression('wink');
    } else if (this.happyFaceTimer > 0) {
      this.setFaceExpression('happy');
    } else if (lootWeight > 0) {
      this.setFaceExpression('determined');
    } else {
      this.setFaceExpression('happy');
    }

    // Torso lean + step vertical bounce + breathing bob + victory hop
    const targetPitch = lootWeight > 0 ? 0.20 * lootWeight : -0.16 * speedRatio;
    this.visualRig.rotation.x = THREE.MathUtils.lerp(
      this.visualRig.rotation.x,
      targetPitch,
      Math.min(1, 12 * dt)
    );

    const victoryHopY =
      this.victoryHopTimer > 0 ? Math.sin((this.victoryHopTimer / 0.42) * Math.PI) * 0.42 : 0;

    if (this.grounded && horizSpeed > 0.4) {
      // Run state: 0.75 rad swing, zero foot slide, 2x step vertical bounce
      const prevStepCount = Math.floor(this.walkPhase / Math.PI);
      this.walkPhase += dt * horizSpeed * WALK_OMEGA_SCALE;
      if (Math.floor(this.walkPhase / Math.PI) !== prevStepCount) {
        this.audio?.playFootstep();
      }
      const swing = Math.sin(this.walkPhase) * 0.75;
      this.stepBounceY = Math.abs(Math.sin(this.walkPhase)) * 0.055 * speedRatio;
      this.visualRig.position.y = this.stepBounceY + victoryHopY;
      if (this.torso) this.torso.position.y = this.torsoBaseY;
      if (this.head) this.head.rotation.y = THREE.MathUtils.lerp(this.head.rotation.y, 0, Math.min(1, 10 * dt));
      if (this.legL) this.legL.rotation.x = swing;
      if (this.legR) this.legR.rotation.x = -swing;
      if (this.armL) {
        this.armL.rotation.x = lootWeight > 0 ? CARRY_ARM_ANGLE : -swing * 0.95;
        this.armL.rotation.z = 0;
      }
      if (this.armR) {
        this.armR.rotation.x = lootWeight > 0 ? CARRY_ARM_ANGLE : swing * 0.95;
        this.armR.rotation.z = 0;
      }
    } else if (!this.grounded) {
      // Jump / Fall state
      this.visualRig.position.y = victoryHopY;
      if (this.torso) this.torso.position.y = this.torsoBaseY;
      const isFalling = this.velocity.y < -1.5;
      const tuck = this.velocity.y > 0 ? 0.55 : 0.25;
      if (this.legL) this.legL.rotation.x = THREE.MathUtils.lerp(this.legL.rotation.x, -tuck, Math.min(1, 14 * dt));
      if (this.legR) this.legR.rotation.x = THREE.MathUtils.lerp(this.legR.rotation.x, tuck * 0.4, Math.min(1, 14 * dt));
      if (isFalling && lootWeight === 0) {
        // Fall: arms up and flailing sinusoidally
        const flail = Math.sin(this.idleTime * 16) * 0.35;
        if (this.armL) {
          this.armL.rotation.x = -2.55 + flail;
          this.armL.rotation.z = 0.28;
        }
        if (this.armR) {
          this.armR.rotation.x = -2.55 - flail;
          this.armR.rotation.z = -0.28;
        }
      } else {
        if (this.armL) {
          this.armL.rotation.x =
            lootWeight > 0
              ? CARRY_ARM_ANGLE
              : THREE.MathUtils.lerp(this.armL.rotation.x, -0.6, Math.min(1, 12 * dt));
          this.armL.rotation.z = 0;
        }
        if (this.armR) {
          this.armR.rotation.x =
            lootWeight > 0
              ? CARRY_ARM_ANGLE
              : THREE.MathUtils.lerp(this.armR.rotation.x, -0.6, Math.min(1, 12 * dt));
          this.armR.rotation.z = 0;
        }
      }
    } else if (this.emoteTimer > 0 && lootWeight === 0) {
      // Emote dance & wave (1.5s)
      const wave = Math.sin(this.idleTime * 14) * 0.45;
      this.visualRig.position.y = Math.abs(Math.sin(this.idleTime * 7)) * 0.1 + victoryHopY;
      if (this.armR) {
        this.armR.rotation.x = 2.6 + wave * 0.4;
        this.armR.rotation.z = -0.35 + wave * 0.4;
      }
      if (this.armL) {
        this.armL.rotation.x = -0.35;
        this.armL.rotation.z = 0.25;
      }
      if (this.legL) this.legL.rotation.x = Math.sin(this.idleTime * 7) * 0.18;
      if (this.legR) this.legR.rotation.x = -Math.sin(this.idleTime * 7) * 0.18;
    } else {
      // Idle: breathing bob (±2 cm at 0.6 Hz) + occasional head look-around
      this.visualRig.position.y = victoryHopY;
      const breath = Math.sin(this.idleTime * 0.6 * Math.PI * 2) * 0.02;
      if (this.torso) this.torso.position.y = this.torsoBaseY + breath;
      if (this.head) {
        const glanceCycle = this.idleTime % 5.5;
        const targetHeadYaw = glanceCycle > 3.8 ? Math.sin((glanceCycle - 3.8) * 3.6) * 0.35 : 0;
        this.head.rotation.y = THREE.MathUtils.lerp(this.head.rotation.y, targetHeadYaw, Math.min(1, 6 * dt));
      }
      if (this.legL) this.legL.rotation.x *= 0.8;
      if (this.legR) this.legR.rotation.x *= 0.8;
      if (this.armL) {
        this.armL.rotation.x = lootWeight > 0 ? CARRY_ARM_ANGLE : this.armL.rotation.x * 0.8;
        this.armL.rotation.z = 0;
      }
      if (this.armR) {
        this.armR.rotation.x = lootWeight > 0 ? CARRY_ARM_ANGLE : this.armR.rotation.x * 0.8;
        this.armR.rotation.z = 0;
      }
    }

    if (this.heldMesh && this.heldMesh.visible) {
      this.heldMesh.rotation.y += dt * 2.2;
    }
  }
}
