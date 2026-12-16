import * as THREE from 'three';
import { bakeOutline } from '../advanced/perf/OutlineBake';
import { Scenery, AQUA, GOLD, WHITE } from '../world/islands/Scenery';
import { dressRunner } from './RunnerGear';
import { getRealSpeedMultiplier } from '../data/speedConfig';
import { SpringSway } from '../advanced/anim/SpringSway';
import type { AudioManager } from '../core/AudioManager';
import type { EventBus, HeldLoot } from '../core/EventBus';
import type { InputSnapshot } from '../core/InputManager';
import { DEFAULT_STEP_UP, resolveCapsuleAABBs, type AABB, type CapsuleCollider } from '../core/Physics';
import { COSMETIC_BY_ID } from '../data/cosmeticConfig';
import { isEpicOrHigher } from '../data/lootConfig';
import { getCarryUpgradeFromPads } from '../data/tycoonConfig';
import type { GameStore } from '../state/GameStore';
import { applyFaceAtlasUV, FACE_CELL, type FaceExpression } from '../world/LevelLoader';

export const PLAYER_BASE_SPEED = 6.0;
const GRAVITY = 37.8;
const JUMP_VELOCITY = 12.0;
const COYOTE_TIME = 0.10;
const JUMP_BUFFER_TIME = 0.12;
/** Extra gravity while falling: snappy arcs (1.8m peak, ~0.58s air time). */
const FALL_GRAVITY_MULT = 1.42;
/** Extra gravity when jump is released early (~1.0m tap hop). */
const JUMP_CUT_GRAVITY_MULT = 2.05;
const GROUND_ACCEL_TIME = 0.12;
const GROUND_DECEL_TIME = 0.08;
const MAX_FALL_SPEED = 36;
/** How far below the feet the ground can be and still keep the player glued to it (stairs, ramps). */
const GROUND_SNAP = 0.3;
/** Arms raised overhead (shoulder pivot) while carrying loot. */
const CARRY_ARM_ANGLE = 2.75;
const RESPAWN_DELAY = 0.8;
/** Walk phase scale matched to 0.72m leg * 0.75 rad swing so feet do not slide at base speed. */
// Stride frequency per m/s. V3 avatar has ~19% longer legs (hip 0.72 → 0.86 m), so fewer, longer steps.
const WALK_OMEGA_SCALE = 1.55;
const RAINBOW_TRAIL_COLORS = [0xff3b4e, 0xffc531, 0x3ddc5f, 0x2fa4ff, 0xa35bff, 0xff3d9a];

export type { FaceExpression };

export function stepHorizontalVelocity(
  vx: number,
  vz: number,
  targetVx: number,
  targetVz: number,
  maxSpeed: number,
  hasInput: boolean,
  grounded: boolean,
  dt: number
): [number, number] {
  const airFactor = grounded ? 1.0 : 0.65;
  const rampTime = hasInput ? GROUND_ACCEL_TIME : GROUND_DECEL_TIME;
  const maxDelta = (Math.max(maxSpeed, 0.1) / rampTime) * airFactor * dt;
  const dx = targetVx - vx;
  const dz = targetVz - vz;
  const dist = Math.hypot(dx, dz);
  if (dist <= maxDelta || dist < 1e-6) {
    return [targetVx, targetVz];
  }
  const scale = maxDelta / dist;
  return [vx + dx * scale, vz + dz * scale];
}

/** V4 D2: movement rules while inside a parkour course volume. */
export interface CourseRules {
  /** Horizontal air speed cap (m/s): speed upgrades don't shrink the gaps. */
  airCap: number;
  /** Ground speed multiplier (narrow beams). */
  groundMult: number;
  assist?: boolean;
}

/** Auto-mantle: grab a ledge whose top is this far above the feet (near the apex). */
export const MANTLE_UP = 0.7;
const MANTLE_SEC = 0.22;

export function simulateJumpArc(holdJump: boolean, dt = 1 / 60): { peakHeight: number; airTime: number } {
  let y = 0;
  let vy = JUMP_VELOCITY;
  let peak = 0;
  let airTime = 0;
  let steps = 0;
  while (steps < 240) {
    const heldNow = holdJump || steps === 0;
    let gravMult = 1.0;
    if (vy < 0) gravMult = FALL_GRAVITY_MULT;
    else if (!heldNow && vy > 2.0) gravMult = JUMP_CUT_GRAVITY_MULT;
    vy = Math.max(-MAX_FALL_SPEED, vy - GRAVITY * gravMult * dt);
    y += vy * dt;
    airTime += dt;
    steps += 1;
    if (y > peak) peak = y;
    if (y <= 0 && steps > 1) {
      break;
    }
  }
  return { peakHeight: peak, airTime };
}

export function computeEffectiveSpeed(
  baseSpeed: number,
  petSpeedBonus: number,
  lootWeight: number,
  carryUpgrade: number,
  speedLevel = 0
): number {
  const carryFactor = Math.max(0.45, 1 - lootWeight * (1 - carryUpgrade));
  const upgradeFactor = getRealSpeedMultiplier(speedLevel);
  return baseSpeed * upgradeFactor * (1 + petSpeedBonus) * carryFactor;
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
  readonly position = new THREE.Vector3(-38, 0.8, -4);
  readonly velocity = new THREE.Vector3();
  /** Simulation position at the start of the last fixed tick, for render interpolation. */
  private readonly prevPosition = new THREE.Vector3(-38, 0.8, -4);
  private launched = false;

  private spawnPoint = new THREE.Vector3(-38, 0.8, -4);
  private spawnYaw = -1.5;
  private yaw = -1.5;
  private grounded = false;
  private wasGrounded = false;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private walkPhase = 0;
  private turnLean = 0;
  private idleTime = 0;
  private stepBounceY = 0;
  private victoryHopTimer = 0;
  private rollTime = 0;
  private slideTime = 0;
  private lean = 0;
  celebrate(): void {
    this.victoryHopTimer = .42;
    this.happyFaceTimer = 1;
  }
  private happyFaceTimer = 0;
  private shockedFaceTimer = 0;
  private blinkCountdown = 3.6;
  private blinkActiveTimer = 0;
  private renderedFaceCell: FaceExpression = 'happy';
  private emoteTimer = 0;
  private spawnPopTimer = 0;
  private sweatTimer = 0;
  private trailTimer = 0;
  private rainbowTrailIdx = 0;

  private squashY = 1.0;
  private squashVelY = 0;
  private landSquashTimer = 0;

  private respawning = false;
  private respawnTimer = 0;
  private stunTimer = 0;
  private invulnTimer = 0;
  private cloakActive = false;
  private dashSpeedBoost = 1.0;
  private lastMaxSpeed = 6.0;
  private grappling = false;
  private grappleStart = new THREE.Vector3();
  private grappleTarget = new THREE.Vector3();
  private grappleElapsed = 0;
  private grappleDuration = 0.45;
  private grappleArc = 1.4;

  private gear: THREE.Mesh[] = [];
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
  /** Pivot at head height so carried relics wobble from their base (Claude track). */
  private heldPivot = new THREE.Group();
  private heldSway = new SpringSway({ gain: 0.03, stiffness: 110, damping: 7.5, maxAngle: 0.5 });
  private packSway = new SpringSway({ gain: 0.016, stiffness: 160, damping: 10, maxAngle: 0.28 });
  private packBaseRot = new THREE.Euler();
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
  private ornaments:THREE.Mesh|null=null;
  private updateOrnaments(island?:string) {
    if (this.ornaments) {
      this.ornaments.removeFromParent();
      this.ornaments.geometry.dispose();
      (this.ornaments.material as THREE.Material).dispose();
      this.ornaments=null;
    }
    if (!island || !this.auraRing) return;
    const s=new Scenery();
    for (let i=0;i<8;i++) {
      const a=s.at(0,0,0,i*Math.PI/4);
      if (island==='hub') {
        a.oval(i%2?0xffacc6:WHITE,0,.11,.86,.12,.12,.12);
        a.oval(WHITE,.06,.19,.87,.04,.04,.04);
      } else if (island==='z1') {
        a.box(GOLD,0,.1,.85,.31,.14,.18);
        a.box(0xffed84,0,.18,.85,.24,.03,.14);
      } else if (island==='z2') {
        a.box(AQUA,-.08,.19,.85,.43,.055,.08,0,0,.51);
        a.box(WHITE,.15,.25,.85,.19,.055,.08,0,0,-.51);
      } else a.gem(0,i%2?.26:.17,.91,i%2?.2:.12,0xaf39ff,0xf9c7ff);
    }
    this.ornaments=s.mesh('heist_aura',false);
    this.auraRing.add(this.ornaments);
  }
  private appliedAuraId = '';
  private auraRing: THREE.Mesh | null = null;
  private auraMat: THREE.MeshStandardMaterial | null = null;
  private cloakMaterial: THREE.MeshStandardMaterial;

  private petSpeedBonusProvider: () => number = () => 0;
  private petJumpBonusProvider: () => number = () => 0;
  /** V4 D2: course rules (null = normal movement). */
  private courseRulesProvider: () => CourseRules | null = () => null;
  private mantle: { fromX: number; fromY: number; fromZ: number; toX: number; toY: number; toZ: number; t: number } | null = null;
  private petCarryBonusProvider: () => number = () => 0;
  private speedLevelProvider: () => number = () => this.store.state.speedLevel ?? 0;

  constructor(
    private store: GameStore,
    private bus: EventBus,
    private audio?: AudioManager
  ) {
    this.group.name = 'player_root';
    // Yaw first, then lean/pitch in the character's own frame. With the default 'XYZ'
    // order the run lean was applied around the WORLD X axis, so running east/west
    // tilted the body sideways (the "runs slanted" bug).
    this.visualRig.rotation.order = 'YXZ';
    this.group.add(this.visualRig);

    this.cloakMaterial = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.75,
      metalness: 0,
      transparent: true,
      opacity: 0.34,
    });

    this.bus.on('LOOT_PLACED', () => this.celebrate());
    this.bus.on('LOOT_PICKED_UP', ({ loot }) => {
      if (isEpicOrHigher(loot.rarity) || loot.mutation !== 'normal') {
        this.shockedFaceTimer = 0.65;
        this.happyFaceTimer = 1.0;
      }
    });
    this.store.subscribe(() => this.syncCosmetics());
  }

  setPetSpeedBonusProvider(fn: () => number): void {
    this.petSpeedBonusProvider = fn;
  }

  setCourseRulesProvider(fn: () => CourseRules | null): void {
    this.courseRulesProvider = fn;
  }

  /** V4 D2: instant move (checkpoint respawn). Clears velocity and any mantle. */
  teleportTo(x: number, y: number, z: number, yaw?: number): void {
    this.rollTime = this.slideTime = 0;
    this.position.set(x, y, z);
    this.prevPosition.set(x, y, z);
    this.jumpBufferTimer = this.coyoteTimer = 0;
    this.turnLean = 0;
    this.group.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.mantle = null;
    this.grappling = false;
    this.launched = false;
    this.grounded = false;
    this.invulnTimer = Math.max(this.invulnTimer, 0.6);
    this.spawnPopTimer = 0.32;
    if (yaw !== undefined) this.yaw = yaw;
  }

  isMantling(): boolean {
    return this.mantle !== null;
  }

  setPetJumpBonusProvider(fn: () => number): void {
    this.petJumpBonusProvider = fn;
  }

  setPetCarryBonusProvider(fn: () => number): void {
    this.petCarryBonusProvider = fn;
  }

  setSpeedLevelProvider(fn: () => number): void {
    this.speedLevelProvider = fn;
  }

  initVisuals(
    parts: Map<string, THREE.Mesh>,
    relicGeometries: Map<string, THREE.BufferGeometry>,
    paletteMaterial: THREE.MeshStandardMaterial,
    spawn: THREE.Vector3,
    facesTexture?: THREE.Texture,
    hatParts?: Map<string, THREE.BufferGeometry>,
    spawnYaw = -1.5
  ): void {
    this.paletteMaterial = paletteMaterial;
    this.shirtMat = paletteMaterial.clone();
    this.shirtMat.vertexColors = true;
    this.pantsMat = paletteMaterial.clone();
    this.pantsMat.vertexColors = true;

    this.hatGeometries = hatParts ?? new Map();
    this.spawnPoint.copy(spawn);
    this.position.copy(spawn);
    this.prevPosition.copy(spawn);
    this.spawnYaw = this.yaw = spawnYaw;
    this.group.position.copy(spawn);

    for (const m of this.gear) {
      m.geometry.dispose();
      if (!Array.isArray(m.material)) m.material.dispose();
    }
    this.gear = [];
    this.visualRig.clear();
    this.outlineMeshes = [];
    this.shirtMeshes = [];
    this.pantsMeshes = [];
    this.nonTintMeshes = [];
    this.appliedShirtId = '';
    this.appliedPantsId = '';
    this.appliedHatId = '';
    this.appliedAuraId = '';
    if (this.auraRing) {
      this.updateOrnaments();
      this.group.remove(this.auraRing);
      this.auraRing.geometry.dispose();
      this.auraMat?.dispose();
      this.auraRing = null;
      this.auraMat = null;
    }

    // C7: bake the outline shell into the part geometry (0 extra draw calls; was a BackSide child mesh per part).
    const attachOutline = (parent: THREE.Mesh, scale = 1.08) => {
      const old = parent.geometry;
      parent.geometry = bakeOutline(old, (scale - 1) * 0.3);
      old.dispose();
    };

    for (const [name, mesh] of parts.entries()) {
      const clone = new THREE.Mesh(mesh.geometry.clone(), paletteMaterial);
      clone.position.copy(mesh.position);
      clone.castShadow = true;
      clone.name = name;
      const detail = dressRunner(clone);
      if (detail) this.gear.push(detail);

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
            alphaTest: 0.03,
            depthWrite: false,
            // Decal sits ~4 mm off the head: pull it forward in depth so it never z-fights.
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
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
        this.packBaseRot.copy(clone.rotation);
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
    this.heldMesh.position.set(0, 0.3, 0);
    this.heldMesh.castShadow = true;
    this.heldMesh.visible = false;
    this.heldPivot.position.set(0, 2.08, -0.1);
    this.heldPivot.rotation.set(0, 0, 0);
    this.heldPivot.clear(); // re-init safe

    // 1-draw-call cosmetic floor aura ring (A7), hidden unless equipped
    const auraGeo = new THREE.RingGeometry(0.58, 0.88, 24);
    auraGeo.rotateX(-Math.PI / 2);
    this.auraMat = new THREE.MeshStandardMaterial({
      color: 0x3ddc5f,
      emissive: 0x3ddc5f,
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.1,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.auraRing = new THREE.Mesh(auraGeo, this.auraMat);
    this.auraRing.name = 'player_aura_ring';
    this.auraRing.position.set(0, 0.06, 0);
    this.auraRing.castShadow = false;
    this.auraRing.receiveShadow = false;
    this.auraRing.visible = false;
    this.group.add(this.auraRing);
    this.heldPivot.add(this.heldMesh);
    this.visualRig.add(this.heldPivot);
    this.heldSway.reset();
    this.packSway.reset();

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

    const nextAuraId = cos.auraId ?? 'aura_none';
    if (nextAuraId !== this.appliedAuraId) {
      this.appliedAuraId = nextAuraId;
      const cfg = COSMETIC_BY_ID[nextAuraId];
      this.updateOrnaments(cfg?.island);
      if (this.auraRing && this.auraMat) {
        if (cfg?.hexColor && nextAuraId !== 'aura_none') {
          this.auraMat.color.setHex(cfg.hexColor);
          this.auraMat.emissive.setHex(cfg.hexColor);
          this.auraRing.visible = true;
        } else {
          this.auraRing.visible = false;
        }
      }
    }
  }

  setFaceExpression(expr: FaceExpression): void {
    this.currentExpression = expr;
    this.syncRenderedFaceCell();
  }

  private syncRenderedFaceCell(): void {
    if (!this.faceQuad) return;
    const isPanicOrShocked = this.currentExpression === 'panic' || this.currentExpression === 'shocked';
    const nextCell: FaceExpression =
      this.blinkActiveTimer > 0 && !isPanicOrShocked ? 'sleepy' : this.currentExpression;
    if (this.renderedFaceCell === nextCell && this.faceQuad.userData.faceInit) return;
    this.renderedFaceCell = nextCell;
    this.faceQuad.userData.faceInit = true;
    applyFaceAtlasUV(this.faceQuad.geometry, nextCell);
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
    void FACE_CELL;
    return {
      pos: this.position.toArray(),
      vel: this.velocity.toArray(),
      grounded: this.grounded,
      coyote: this.coyoteTimer,
      jumpBuffer: this.jumpBufferTimer,
      respawning: this.respawning,
      grappling: this.grappling,
      expression: this.currentExpression,
      renderedFaceCell: this.renderedFaceCell,
      blinking: this.blinkActiveTimer > 0,
    };
  }

  getYaw(): number {
    return this.yaw;
  }

  /** Top run speed from the last tick (carry weight, upgrades, dash). Read by guards (C1). */
  getEffectiveSpeed(): number {
    return this.lastMaxSpeed;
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
    for(const mesh of this.gear) mesh.visible = !active;
    if(this.faceQuad) this.faceQuad.visible = !active;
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

  getDashBoost(): number {
    return this.dashSpeedBoost;
  }

  setDashBoost(multiplier: number): void {
    this.dashSpeedBoost = multiplier;
  }

  applyDashImpulse(speed: number): void {
    this.slideTime = .35;
    const dirX = -Math.sin(this.yaw);
    const dirZ = -Math.cos(this.yaw);
    this.velocity.x = dirX * speed;
    this.velocity.z = dirZ * speed;
  }

  startGrapple(target: THREE.Vector3, duration: number, arc = 1.4): void {
    this.grappleArc = arc;
    this.grappling = true;
    this.grappleStart.copy(this.position);
    this.grappleTarget.set(target.x, Math.max(0.5, target.y - 1.2), target.z);
    this.grappleElapsed = 0;
    this.grappleDuration = duration;
    this.velocity.set(0, 0, 0);
  }

  applyLaunch(velY: number, velZ: number, velX = 0): void {
    this.grounded = false;
    this.coyoteTimer = 0;
    this.velocity.x = velX;
    this.velocity.y = velY;
    this.velocity.z = velZ;
    this.launched = true;
    this.squashY = 1.28;
    this.audio?.playJump();
  }

  isGrounded(): boolean {
    return this.grounded;
  }

  isStunned(): boolean {
    return this.stunTimer > 0;
  }

  getStunRemaining(): number {
    return this.stunTimer;
  }

  isLaunched(): boolean {
    return this.launched;
  }

  triggerHazardStun(knockX: number, knockZ: number, duration = 0.6): HeldLoot | null {
    if (this.respawning || this.stunTimer > 0 || this.invulnTimer > 0) return null;
    const dropped = this.store.heldLoot;
    if (dropped) {
      this.store.heldLoot = null;
      this.store.notify();
    }
    this.stunTimer = duration;
    this.invulnTimer = duration + 0.65;
    this.shockedFaceTimer = duration + 0.3;
    this.grappling = false;
    this.emoteTimer = 0;
    this.squashY = 0.82;
    this.squashVelY = 0;
    this.velocity.set(knockX, 5.2, knockZ);
    this.grounded = false;
    this.bus.emit('PARTICLE_BURST', {
      color: 0xff3b4e,
      count: 14,
      position: { x: this.position.x, y: this.position.y + 0.95, z: this.position.z },
    });
    return dropped;
  }

  triggerCaught(reason: 'laser' | 'saw' | 'warden' | 'fall', keepLootPending = false): HeldLoot | null {
    if (this.respawning) return null;
    const dropped = this.store.heldLoot;
    if (!keepLootPending) {
      this.store.heldLoot = null;
      this.store.carryStack = []; // C5: a capture loses the whole stack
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

  /** Find a ledge the capsule is pressing into whose top is within reach; start the pull-up. */
  private tryStartMantle(colliders: readonly AABB[], dirX: number, dirZ: number): void {
    const r = 0.42;
    const feet = this.position.y;
    let best: AABB | null = null;
    let bestD = Infinity;
    for (const b of colliders) {
      if (b.enabled === false) continue;
      const top = b.maxY - feet;
      if (top <= 0.2 || top > MANTLE_UP) continue;
      const cx = Math.max(b.minX, Math.min(this.position.x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(this.position.z, b.maxZ));
      const dx = cx - this.position.x;
      const dz = cz - this.position.z;
      const d = Math.hypot(dx, dz);
      if (d > r + 0.08) continue;
      if (d > 1e-4 && (dx * dirX + dz * dirZ) / d < 0.35) continue; // must face the ledge
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    if (!best) return;
    // Land a bit inside the ledge along the move direction.
    const tx = Math.max(best.minX + r * 0.6, Math.min(this.position.x + dirX * (r + 0.35), best.maxX - r * 0.6));
    const tz = Math.max(best.minZ + r * 0.6, Math.min(this.position.z + dirZ * (r + 0.35), best.maxZ - r * 0.6));
    const ty = best.maxY + 0.01;
    // Clearance: nothing overlapping the standing capsule on top.
    for (const b of colliders) {
      if (b === best || b.enabled === false) continue;
      if (b.maxY <= ty + 0.02 || b.minY >= ty + 1.7) continue;
      if (tx + r <= b.minX || tx - r >= b.maxX || tz + r <= b.minZ || tz - r >= b.maxZ) continue;
      return;
    }
    this.mantle = { fromX: this.position.x, fromY: this.position.y, fromZ: this.position.z, toX: tx, toY: ty, toZ: tz, t: 0 };
    this.velocity.set(0, 0, 0);
    this.bus.emit('PARTICLE_BURST', { color: 0xe2e8f0, count: 4, position: { x: tx, y: ty + 0.05, z: tz } });
  }

  completeRespawn(savedLoot = false): void {
    this.respawning = false;
    this.respawnTimer = 0;
    this.stunTimer = 0;
    this.landSquashTimer = 0;
    this.invulnTimer = 1.1;
    this.spawnPopTimer = 0.32;
    this.position.copy(this.spawnPoint);
    this.prevPosition.copy(this.spawnPoint);
    this.jumpBufferTimer = this.coyoteTimer = this.turnLean = 0;
    this.grounded = false;
    this.rollTime = this.slideTime = 0;
    this.visualRig.rotation.y = this.yaw = this.spawnYaw;
    this.velocity.set(0, 0, 0);
    this.mantle = null;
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
    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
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

    // V4 D2: auto-mantle pull-up overrides physics for ~0.2 s
    if (this.mantle) {
      const m = this.mantle;
      m.t = Math.min(1, m.t + dt / MANTLE_SEC);
      const up = Math.min(1, m.t / 0.6); // rise first, then roll forward
      const fwd = m.t < 0.4 ? 0 : (m.t - 0.4) / 0.6;
      this.position.set(m.fromX + (m.toX - m.fromX) * fwd, m.fromY + (m.toY - m.fromY) * (1 - (1 - up) * (1 - up)), m.fromZ + (m.toZ - m.fromZ) * fwd);
      this.velocity.set(0, 0, 0);
      if (m.t >= 1) {
        this.mantle = null;
        this.grounded = true;
        this.squashY = 0.92;
      }
      this.group.position.copy(this.position);
      this.updateVisuals(dt, 0);
      return;
    }

    // Grapple flight overrides standard physics briefly
    if (this.grappling) {
      this.grappleElapsed += dt;
      const t = Math.min(1, this.grappleElapsed / this.grappleDuration);
      const ease = 1 - Math.pow(1 - t, 2);
      this.position.lerpVectors(this.grappleStart, this.grappleTarget, ease);
      this.position.y += Math.sin(t * Math.PI) * this.grappleArc;
      if (t >= 1) {
        this.grappling = false;
        this.velocity.y = 2.0;
      }
      this.group.position.copy(this.position);
      this.updateVisuals(dt, 0);
      return;
    }

    const stunned = this.stunTimer > 0;
    const course = this.courseRulesProvider();
    const extraGrace = course?.assist ? .065 : 0;
    // Coyote time + Jump buffer
    if (this.grounded && !stunned) {
      this.coyoteTimer = COYOTE_TIME + extraGrace;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (input.jumpPressed && !stunned) {
      this.jumpBufferTimer = JUMP_BUFFER_TIME + extraGrace;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    // Effective speed with Carry-Weight formula (reduced by Ember Drake + base carry pads)
    const lootWeight = this.store.carryWeight();
    const carryUpgrade = Math.min(0.85, getCarryUpgradeFromPads(this.store.state.unlockedPads) + this.petCarryBonusProvider());
    const petSpeedBonus = this.petSpeedBonusProvider();
    const speedLevel = this.speedLevelProvider();
    const streetSpeed = computeEffectiveSpeed(PLAYER_BASE_SPEED, petSpeedBonus, lootWeight, carryUpgrade, speedLevel) * this.dashSpeedBoost;
    // Keep upgraded shoes from launching a runner straight off small platforms.
    const maxSpeed = course ? Math.min(streetSpeed,course.airCap) * (this.grounded ? course.groundMult : 1) : streetSpeed;
    this.lastMaxSpeed = maxSpeed;

    // Transform input relative to camera yaw
    const sinY = Math.sin(cameraYaw);
    const cosY = Math.cos(cameraYaw);
    const rawMoveX = stunned ? 0 : input.moveX;
    const rawMoveZ = stunned ? 0 : input.moveZ;
    const moveWorldX = rawMoveX * cosY + rawMoveZ * sinY;
    const moveWorldZ = -rawMoveX * sinY + rawMoveZ * cosY;
    const inputLen = Math.hypot(moveWorldX, moveWorldZ);

    let bank = 0;
    if (inputLen > 0.05) {
      this.emoteTimer = 0; // moving cancels emote cleanly
      // Normalize only full deflection. Preserve slow analog movement on beams.
      const speed = maxSpeed / Math.max(1,inputLen);
      const targetVx = moveWorldX * speed;
      const targetVz = moveWorldZ * speed;
      const [nvx, nvz] = stepHorizontalVelocity(
        this.velocity.x,
        this.velocity.z,
        targetVx,
        targetVz,
        maxSpeed,
        true,
        this.grounded,
        dt
      );
      this.velocity.x = nvx;
      this.velocity.z = nvz;

      const targetYaw = Math.atan2(-moveWorldX, -moveWorldZ);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      bank = this.grounded ? Math.sin(diff) * 0.22 * Math.min(inputLen, 1) : 0;
      this.yaw += diff * (1 - Math.exp(-17 * dt));
    } else if (this.dashSpeedBoost <= 1.05) {
      const [nvx, nvz] = stepHorizontalVelocity(
        this.velocity.x,
        this.velocity.z,
        0,
        0,
        maxSpeed,
        false,
        this.grounded,
        dt
      );
      this.velocity.x = nvx;
      this.velocity.z = nvz;
    }

    this.turnLean = THREE.MathUtils.damp(this.turnLean, bank, 11, dt);

    // Execute buffered/coyote jump (boosted by Cyber Falcon)
    if (!stunned && this.coyoteTimer > 0 && this.jumpBufferTimer > 0) {
      // Courses use the locked jump (validator metrics): no pet jump bonus inside.
      const jumpMult = course ? 1 : 1 + Math.min(0.35, this.petJumpBonusProvider());
      this.velocity.y = JUMP_VELOCITY * jumpMult;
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

    // V4 D2: inside a course, horizontal air speed is capped so speed upgrades
    // help reach/escape vaults but never shrink their gaps.
    if (course && !this.grounded) {
      const hs = Math.hypot(this.velocity.x, this.velocity.z);
      if (hs > course.airCap) {
        const k = course.airCap / hs;
        this.velocity.x *= k;
        this.velocity.z *= k;
      }
    }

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
      if (!this.wasGrounded && preImpactVy < -4.0) {
        this.squashY = 0.9;
        this.squashVelY = 0;
        this.landSquashTimer = 0.08;
        if (preImpactVy < -15 && Math.hypot(this.velocity.x,this.velocity.z) > 3 && !this.store.heldLoot) this.rollTime = .38;
        this.audio?.playLand();
        this.bus.emit('PARTICLE_BURST', {
          color: 0xe2e8f0,
          count: 7,
          position: { x: this.position.x, y: this.position.y + 0.08, z: this.position.z },
        });
      }
      this.velocity.y = 0;
    }
    if (result.hitCeiling && this.velocity.y > 0) {
      this.velocity.y = 0;
    }

    // V4 D2: auto-mantle — pressing into a ledge near the top of a jump pulls up onto it.
    if (!this.grounded && result.hitWall && this.velocity.y < 4 && inputLen > 0.3 && !stunned) {
      this.tryStartMantle(colliders, moveWorldX / inputLen, moveWorldZ / inputLen);
    }

    // Fall out-of-bounds recovery
    if (this.position.y < -8) {
      this.triggerCaught('fall');
      return;
    }

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.updateVisuals(dt, horizSpeed);
  }

  /** Pose only the rendered bones. The collider and camera stay on the feet. */
  private actionPose(dt:number, loaded:boolean) {
    this.slideTime = Math.max(0,this.slideTime-dt);
    this.rollTime = Math.max(0,this.rollTime-dt);
    if (this.isStunned()) {
      this.rollTime = this.slideTime = 0;
      return;
    }
    const rig = this.visualRig;
    const limbs = (a:number,b:number,l:number,r:number) => {
      if (this.armL) this.armL.rotation.x = a;
      if (this.armR) this.armR.rotation.x = b;
      if (this.legL) this.legL.rotation.x = l;
      if (this.legR) this.legR.rotation.x = r;
    };
    if (this.mantle) {
      const pull = Math.sin(Math.PI*this.mantle.t);
      rig.rotation.x = -.47*pull;
      limbs(2.65-1.65*pull,2.38-1.5*pull,1.48*pull,-.6*pull);
    } else if (this.rollTime && !loaded && !this.store.state.settings.reduceFlashing) {
      const t = 1-this.rollTime/.38;
      const tuck = Math.sin(Math.PI*t);
      const pitch = -2*Math.PI*t;
      rig.rotation.x = pitch;
      rig.scale.y *= 1-.21*tuck;
      // Pivot around the hips while rolling forward along local -Z.
      rig.position.y += 1-Math.cos(pitch)*rig.scale.y;
      rig.position.x = -Math.sin(this.yaw)*Math.sin(pitch)*rig.scale.y;
      rig.position.z = -Math.cos(this.yaw)*Math.sin(pitch)*rig.scale.y;
      limbs(1.6*tuck,1.6*tuck,1.38*tuck,1.62*tuck);
    } else if (this.slideTime && this.grounded) {
      const t = Math.sin(Math.PI*this.slideTime/.35);
      rig.rotation.x = .49*t;
      rig.scale.y *= 1-.28*t;
      limbs(loaded?CARRY_ARM_ANGLE:-.8*t,loaded?CARRY_ARM_ANGLE:.37*t,1.48*t,.87*t);
    } else if (this.victoryHopTimer && !loaded) {
      const t = Math.sin(Math.PI*this.victoryHopTimer/.42);
      limbs(2.85*t,2.85*t,.38*t,-.38*t);
      if (this.armL) this.armL.rotation.z = -.58*t;
      if (this.armR) this.armR.rotation.z = .58*t;
    }
  }

  private updateVisuals(dt: number, horizSpeed: number): void {
    this.idleTime += dt;
    if (this.victoryHopTimer > 0) this.victoryHopTimer = Math.max(0, this.victoryHopTimer - dt);
    if (this.shockedFaceTimer > 0) this.shockedFaceTimer = Math.max(0, this.shockedFaceTimer - dt);
    else if (this.happyFaceTimer > 0) this.happyFaceTimer = Math.max(0, this.happyFaceTimer - dt);
    if (this.emoteTimer > 0) this.emoteTimer = Math.max(0, this.emoteTimer - dt);
    if (this.spawnPopTimer > 0) this.spawnPopTimer = Math.max(0, this.spawnPopTimer - dt);

    if (this.blinkActiveTimer > 0) {
      this.blinkActiveTimer = Math.max(0, this.blinkActiveTimer - dt);
    } else {
      this.blinkCountdown -= dt;
      if (this.blinkCountdown <= 0) {
        this.blinkActiveTimer = 0.12;
        this.blinkCountdown = 3.0 + Math.random() * 3.0;
      }
    }

    // Hold landing squash at 0.9 for 80ms, then spring back cleanly
    if (this.landSquashTimer > 0) {
      this.landSquashTimer = Math.max(0, this.landSquashTimer - dt);
      this.squashY = 0.9;
      this.squashVelY = 0;
    } else {
      const k = 180;
      const damp = 18;
      const force = (1.0 - this.squashY) * k - this.squashVelY * damp;
      this.squashVelY += force * dt;
      this.squashY += this.squashVelY * dt;
    }
    const xzScale = 1 / Math.sqrt(Math.max(0.55, this.squashY));

    let popScale = 1.0;
    if (this.spawnPopTimer > 0) {
      const p = 1 - this.spawnPopTimer / 0.32;
      popScale = p < 0.7 ? 0.15 + (p / 0.7) * 0.97 : 1.12 - ((p - 0.7) / 0.3) * 0.12;
    }

    this.visualRig.scale.set(xzScale * popScale, this.squashY * popScale, xzScale * popScale);
    this.visualRig.rotation.y = this.yaw;
    this.visualRig.rotation.z = this.turnLean;
    if (this.torso) {
      const twist = this.grounded && horizSpeed > 0.4 ? Math.sin(this.walkPhase) * 0.095 : 0;
      this.torso.rotation.y = THREE.MathUtils.damp(this.torso.rotation.y, twist, 15, dt);
    }

    if (this.auraRing && this.auraMat) {
      const auraCfg = COSMETIC_BY_ID[this.store.state.cosmetics?.auraId ?? 'aura_none'];
      const hasAura = Boolean(auraCfg?.hexColor) && !this.cloakActive && !this.respawning;
      this.auraRing.visible = hasAura;
      if (hasAura) {
        if (this.store.state.settings.reduceFlashing) {
          this.auraRing.scale.setScalar(1.0);
          this.auraMat.emissiveIntensity = 0.4;
        } else {
          // <= 1.2 Hz gentle pulse & slow rotation (< 1.5 Hz cap)
          this.auraRing.rotation.y += dt * 1.1;
          const wave = Math.sin(this.idleTime * Math.PI * 2 * 1.2);
          this.auraRing.scale.setScalar(1 + wave * 0.06);
          this.auraMat.emissiveIntensity = 0.42 + wave * 0.14;
        }
      }
    }

    const lootWeight = this.store.carryWeight();
    const speedRatio = Math.min(1, horizSpeed / PLAYER_BASE_SPEED);

    // Loot sack grows cleanly from 0.6 -> 1.2 with carried weight
    if (this.backpack) {
      const targetS = lootWeight > 0 ? 0.6 + Math.min(1, lootWeight) * 0.6 : 0.6;
      const cur = this.backpack.scale.x;
      const next = THREE.MathUtils.lerp(cur, targetS, Math.min(1, 12 * dt));
      this.backpack.scale.set(next, next, next * 1.05);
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

    // Face expression selection + periodic 0.12s blink
    if (this.stunTimer > 0 || this.store.wardenState === 'CHASE' || this.store.wardenState === 'ALERT') {
      this.setFaceExpression('panic');
    } else if (this.shockedFaceTimer > 0) {
      this.setFaceExpression('shocked');
    } else if (this.happyFaceTimer > 0) {
      this.setFaceExpression('cheer');
    } else if (this.emoteTimer > 0) {
      this.setFaceExpression('wink');
    } else if (lootWeight > 0) {
      this.setFaceExpression('determined');
    } else {
      this.setFaceExpression('happy');
    }

    // Torso lean + step vertical bounce + breathing bob + victory hop
    const targetPitch = lootWeight > 0 ? 0.20 * lootWeight : -0.16 * speedRatio;
    this.lean = THREE.MathUtils.damp(this.lean, targetPitch, 12, dt);
    this.visualRig.rotation.x = this.lean;
    this.visualRig.position.x = this.visualRig.position.z = 0;

    const victoryHopY =
      this.victoryHopTimer > 0 ? Math.sin((this.victoryHopTimer / 0.42) * Math.PI) * 0.42 : 0;

    if (this.grounded && horizSpeed > 0.4) {
      // Run state: 0.75 rad swing, zero foot slide, 2x step vertical bounce
      const prevStepCount = Math.floor(this.walkPhase / Math.PI);
      this.walkPhase += dt * Math.min(16.8, horizSpeed * WALK_OMEGA_SCALE);
      if (Math.floor(this.walkPhase / Math.PI) !== prevStepCount) {
        this.audio?.playFootstep();
      }
      const swing = Math.sin(this.walkPhase) * (0.24 + 0.53 * speedRatio);
      this.stepBounceY = (1 + Math.cos(this.walkPhase * 2)) * 0.028 * speedRatio;
      this.visualRig.position.y = this.stepBounceY + victoryHopY;
      if (this.torso) this.torso.position.y = this.torsoBaseY;
      if (this.head) this.head.rotation.y = THREE.MathUtils.lerp(this.head.rotation.y, 0, Math.min(1, 10 * dt));
      if (this.legL) this.legL.rotation.x = swing;
      if (this.legR) this.legR.rotation.x = -swing;
      if (this.armL) {
        this.armL.rotation.x = lootWeight > 0 ? CARRY_ARM_ANGLE : -swing * 0.95;
        this.armL.rotation.z = -.075 * speedRatio;
      }
      if (this.armR) {
        this.armR.rotation.x = lootWeight > 0 ? CARRY_ARM_ANGLE : swing * 0.95;
        this.armR.rotation.z = .075 * speedRatio;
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

    this.actionPose(dt,lootWeight > 0);

    if (this.heldMesh && this.heldMesh.visible) {
      this.heldMesh.rotation.y += dt * 2.2;
      this.heldSway.update(dt, this.velocity.x, this.velocity.y, this.velocity.z, this.yaw);
      this.heldPivot.rotation.set(this.heldSway.pitch, 0, this.heldSway.roll);
    } else {
      this.heldSway.reset();
      this.heldPivot.rotation.set(0, 0, 0);
    }
    if (this.backpack) {
      this.packSway.update(dt, this.velocity.x, this.velocity.y, this.velocity.z, this.yaw);
      this.backpack.rotation.set(
        this.packBaseRot.x + this.packSway.pitch,
        this.packBaseRot.y,
        this.packBaseRot.z + this.packSway.roll
      );
    }
  }
}
