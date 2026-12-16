import * as THREE from 'three';
import { groundedStep, type NavGrid, type NavPoint } from '../advanced/guide/NavGrid';
import { bakeOutline } from '../advanced/perf/OutlineBake';
import type { EventBus } from '../core/EventBus';
import { pointInsideAABB, type AABB } from '../core/Physics';
import type { GameStore } from '../state/GameStore';
import { applyFaceAtlasUV } from '../world/LevelLoader';
import { PLAYER_BASE_SPEED, type PlayerController } from './PlayerController';

export type WardenState = 'PATROL' | 'ALERT' | 'CHASE' | 'RETURN';

const VISION_RANGE = 18.5;
const VISION_COS_HALF_ANGLE = Math.cos((55 * Math.PI) / 180);
const ALERT_DURATION = 0.8;
const SEARCH_SECONDS = 2.2;
const CATCH_RADIUS = 1.95;

export class WardenAI {
  wanted = 0;
  sealPhase = -1;
  resting = false;
  readonly group = new THREE.Group();
  readonly position = new THREE.Vector3(0, 0, -34);

  private state: WardenState = 'PATROL';
  private waypoints: THREE.Vector3[] = [];
  private wpIndex = 0;
  private nav?: NavGrid;
  private path: NavPoint[] = [];
  private pathIndex = 0;
  private nextRepath = 0;
  private yaw = 0;
  private alertTimer = 0;
  private unseenTime = 0;
  private lastSeen = new THREE.Vector3();
  private chaseTmp = new THREE.Vector3();
  private walkPhase = 0;
  private armL: THREE.Object3D | null = null;
  private armR: THREE.Object3D | null = null;
  private legL: THREE.Object3D | null = null;
  private legR: THREE.Object3D | null = null;
  private sirenMesh: THREE.Mesh | null = null;
  private sirenElapsed = 0;
  private eyeMat: THREE.MeshBasicMaterial;
  private sirenMat: THREE.MeshStandardMaterial;
  private flashlightMat: THREE.MeshBasicMaterial;
  private stealthMultiplierProvider: () => number = () => 1.0;

  constructor(private store: GameStore, private bus: EventBus) {
    this.group.name = 'warden_root';

    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb020 });
    this.sirenMat = new THREE.MeshStandardMaterial({
      color: 0xff2255,
      emissive: 0xff2255,
      emissiveIntensity: 0.7,
      roughness: 0.4,
      metalness: 0,
    });
    this.flashlightMat = new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  setStealthMultiplierProvider(fn: () => number): void {
    this.stealthMultiplierProvider = fn;
  }

  init(
    parts: Map<string, THREE.Mesh>,
    waypoints: THREE.Vector3[],
    paletteMaterial: THREE.MeshStandardMaterial,
    facesTexture?: THREE.Texture
  ): void {
    this.waypoints = waypoints.length > 0 ? waypoints : [new THREE.Vector3(0, 0, -48)];
    this.position.copy(this.waypoints[0]!);
    this.group.position.copy(this.position);
    this.sirenMesh = null;

    for (const child of [...this.group.children]) {
      if (child.name.startsWith('warden_')) {
        this.group.remove(child);
      }
    }

    // C7: outline baked into the geometry (was one extra BackSide mesh per part).
    const addOutline = (mesh: THREE.Mesh, scale = 1.05) => {
      mesh.geometry = bakeOutline(mesh.geometry, (scale - 1) * 0.6);
    };

    for (const [name, mesh] of parts.entries()) {
      const mat: THREE.Material =
        name === 'warden_eye'
          ? this.eyeMat
          : name === 'warden_siren'
            ? this.sirenMat
            : paletteMaterial;
      const clone = new THREE.Mesh(mesh.geometry, mat);
      clone.position.copy(mesh.position);
      clone.castShadow = name !== 'warden_siren';
      clone.name = name;

      if (name === 'warden_eye') {
        this.group.add(clone);
      } else if (name === 'warden_siren') {
        this.sirenMesh = clone;
        this.group.add(clone);
      } else if (name === 'warden_head') {
        addOutline(clone, 1.05);
        if (facesTexture) {
          const faceGeo = new THREE.PlaneGeometry(0.46, 0.42);
          applyFaceAtlasUV(faceGeo, 'determined');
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
          const faceQuad = new THREE.Mesh(faceGeo, faceMat);
          faceQuad.position.set(0, -0.02, -0.294);
          faceQuad.rotation.y = Math.PI;
          clone.add(faceQuad);
        }
        // Attach additive downward-angled flashlight beam cone to 2.4m Warden head (no scene light)
        const beamGeo = new THREE.ConeGeometry(1.4, 7.6, 12, 1, true);
        beamGeo.translate(0, -3.8, 0);
        beamGeo.rotateX(-Math.PI * 0.60);
        const beam = new THREE.Mesh(beamGeo, this.flashlightMat);
        beam.name = 'warden_flashlight_beam';
        beam.position.set(0, 0.12, -0.34);
        clone.add(beam);
        this.group.add(clone);
      } else {
        addOutline(clone, 1.05);
        this.group.add(clone);
        if (name === 'warden_arm_l') this.armL = clone;
        if (name === 'warden_arm_r') this.armR = clone;
        if (name === 'warden_leg_l') this.legL = clone;
        if (name === 'warden_leg_r') this.legR = clone;
      }
    }
  }

  setNavigation(nav: NavGrid): void {
    this.nav = nav;
    this.nextRepath = 0;
  }

  getState(): WardenState {
    return this.state;
  }

  triggerExternalAlert(): void {
    if (this.state === 'PATROL' || this.state === 'RETURN') {
      this.setState('ALERT');
    }
  }

  private setState(next: WardenState): void {
    if (this.state === next) return;
    this.state = next;
    this.nextRepath = 0;
    this.store.wardenState = next;
    const chasing = next === 'ALERT' || next === 'CHASE';
    this.eyeMat.color.setHex(chasing ? 0xff2e4c : 0xffb020);
    this.flashlightMat.color.setHex(chasing ? 0xff7080 : 0xfff3b0);
    this.flashlightMat.opacity = chasing ? 0.24 : 0.16;

    if (next === 'ALERT') {
      this.alertTimer = ALERT_DURATION;
      this.bus.emit('FLOATING_TEXT_REQUEST', {
        text: '!',
        color: '#ff2255',
        position: { x: this.position.x, y: this.position.y + 3.0, z: this.position.z },
        scale: 1.5,
      });
    }
    this.bus.emit('WARDEN_STATE_CHANGED', {
      state: next,
      position: { x: this.position.x, y: this.position.y, z: this.position.z },
    });
  }

  update(
    dt: number,
    player: PlayerController,
    safeZone: AABB,
    decoyPosition: THREE.Vector3 | null,
    spotlightTriggered: boolean,
    /** The Warden's own zone (level zoneBounds.z3). Without it, falls back to the legacy z-line. */
    territory?: AABB
  ): boolean {
    const playerInSafeHub = pointInsideAABB(
      player.position.x,
      player.position.y,
      player.position.z,
      safeZone
    );
    // Real zone containment: the old `z <= -27.5` line also matched Zone 2 in the
    // hub-and-spokes layout, so the Warden alerted on players who were nowhere near it.
    const inTerritory = (margin: number) =>
      territory
        ? player.position.x >= territory.minX - margin &&
          player.position.x <= territory.maxX + margin &&
          player.position.z >= territory.minZ - margin &&
          player.position.z <= territory.maxZ + margin
        : player.position.z <= -27.5 + margin;
    const playerInZone3 = inTerritory(0) && !player.isRespawning();

    if (spotlightTriggered && !player.isCloaked() && playerInZone3) {
      this.triggerExternalAlert();
    }

    const canSeePlayer =
      !player.isCloaked() &&
      !playerInSafeHub &&
      !player.isRespawning() &&
      playerInZone3 &&
      this.checkVisionCone(player.position);

    let caughtPlayer = false;

    switch (this.state) {
      case 'PATROL': {
        const target = this.waypoints[this.wpIndex]!;
        const arrived = this.moveToward(target, PLAYER_BASE_SPEED * 0.65, dt);
        if (arrived) {
          this.wpIndex = (this.wpIndex + 1) % this.waypoints.length;
        }
        if (decoyPosition || canSeePlayer) {
          this.setState('ALERT');
        }
        break;
      }

      case 'ALERT': {
        if (!decoyPosition && (!playerInZone3 || playerInSafeHub || player.isCloaked())) {
          this.setState('RETURN');
          break;
        }
        const lookTarget = decoyPosition ?? player.position;
        this.facePoint(lookTarget, dt * 10);
        this.alertTimer -= dt;
        if (this.alertTimer <= 0) {
          this.lastSeen.copy(lookTarget);
          this.unseenTime = 0;
          this.setState('CHASE');
        }
        break;
      }

      case 'CHASE': {
        if (
          !decoyPosition &&
          (playerInSafeHub || player.isCloaked() || player.isRespawning() || !inTerritory(3))
        ) {
          this.setState('RETURN');
          break;
        }

        // A pillar breaks contact. Search the last known position instead of
        // tracking through walls indefinitely. A fresh spotlight ping renews it.
        const visible = this.position.distanceToSquared(player.position) <= 26 ** 2 &&
          this.clearLine(player.position, 1.5);
        if (decoyPosition || spotlightTriggered || visible) {
          this.lastSeen.copy(decoyPosition ?? player.position);
          this.unseenTime = 0;
        } else if ((this.unseenTime += dt) > SEARCH_SECONDS) {
          this.setState('RETURN');
          break;
        }
        const chaseTarget = this.lastSeen;
        // Never leave its own zone (falls back to the Safe Hub line without a territory).
        if (territory) {
          this.chaseTmp.set(
            THREE.MathUtils.clamp(chaseTarget.x, territory.minX + 1, territory.maxX - 1),
            0,
            THREE.MathUtils.clamp(chaseTarget.z, territory.minZ + 1, territory.maxZ - 1)
          );
        } else {
          this.chaseTmp.set(chaseTarget.x, 0, Math.min(chaseTarget.z, safeZone.minZ - 1.2));
        }
        const clampedTarget = this.chaseTmp;
        // Explorers can pull away on foot. A relic makes escape a real chase.
        if (this.resting) {
          this.facePoint(clampedTarget, dt * 7);
          break;
        }
        const pace = this.sealPhase >= 0 ? .68 + this.sealPhase * .075 :
          (this.store.heldLoot ? 1.15 : 0.92) + .032 * this.wanted;
        this.moveToward(clampedTarget, PLAYER_BASE_SPEED * pace, dt);

        if (!decoyPosition && !player.isCloaked() && !player.isInvulnerable()) {
          const dist = Math.hypot(
            player.position.x - this.position.x,
            player.position.z - this.position.z
          );
          if (dist <= CATCH_RADIUS && Math.abs(player.position.y - this.position.y) < 3.0 &&
              this.clearLine(player.position, 1.5)) {
            caughtPlayer = true;
            this.setState('RETURN');
          }
        }
        break;
      }

      case 'RETURN': {
        const nearest = this.getNearestWaypointIndex();
        this.wpIndex = nearest;
        const arrived = this.moveToward(this.waypoints[nearest]!, PLAYER_BASE_SPEED * 0.85, dt);
        if (canSeePlayer || decoyPosition) {
          this.setState('ALERT');
        } else if (arrived) {
          this.setState('PATROL');
        }
        break;
      }
    }

    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;
    this.animateLimbs(dt);
    this.updateSiren(dt);
    return caughtPlayer;
  }

  private updateSiren(dt: number): void {
    this.sirenElapsed += dt;
    const chasing = this.state === 'CHASE' || this.state === 'ALERT';
    if (!chasing) {
      this.sirenMat.color.setHex(0xffb020);
      this.sirenMat.emissive.setHex(0xffb020);
      this.sirenMat.emissiveIntensity = 0.45;
      return;
    }
    if (this.store.state.settings.reduceFlashing) {
      this.sirenMat.color.setHex(0xff2255);
      this.sirenMat.emissive.setHex(0xff2255);
      this.sirenMat.emissiveIntensity = 0.9;
      return;
    }
    // Smooth 1.2 Hz siren color transition (crimson <-> police cyan)
    const t = 0.5 + 0.5 * Math.sin(this.sirenElapsed * Math.PI * 2 * 1.2);
    this.sirenMat.color.setHex(t > 0.5 ? 0xff2255 : 0x2fd6ff);
    this.sirenMat.emissive.copy(this.sirenMat.color);
    this.sirenMat.emissiveIntensity = 0.55 + t * 0.5;
    if (this.sirenMesh) this.sirenMesh.rotation.y += dt * 3.0;
  }

  private checkVisionCone(targetPos: THREE.Vector3): boolean {
    const dx = targetPos.x - this.position.x;
    const dz = targetPos.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    const effectiveRange = VISION_RANGE * Math.max(0.45, Math.min(1.0, this.stealthMultiplierProvider()));
    if (dist > effectiveRange || dist < 0.001) return false;

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
    return dot >= VISION_COS_HALF_ANGLE && this.clearLine(targetPos, 1.5);
  }

  // Eye height for vision, step height for choosing a direct route.
  private clearLine(target: THREE.Vector3, clearance: number): boolean {
    if (!this.nav) return true;
    const dx = target.x - this.position.x, dz = target.z - this.position.z;
    const steps = Math.ceil(Math.hypot(dx, dz) / (this.nav.cell * 0.4));
    for (let i = 1; i <= steps; i++) {
      const y = this.nav.heightAt(this.position.x + dx * i / steps, this.position.z + dz * i / steps);
      if (y === null || Math.abs(y - this.position.y) > clearance) return false;
    }
    return true;
  }

  private moveToward(target: THREE.Vector3, speed: number, dt: number): boolean {
    const here = this.position;
    if (Math.hypot(target.x - here.x, target.z - here.z) < 0.4) {
      this.nextRepath = 0;
      return true;
    }
    let goal: NavPoint = target;
    this.nextRepath -= dt;
    if (this.nav && !this.clearLine(target, 0.7)) {
      if (this.nextRepath <= 0) {
        const route = this.nav.findPath(here.x, here.y, here.z, target.x, 0, target.z, 4000);
        this.path = route.points;
        this.pathIndex = this.path.length > 1 ? 1 : 0;
        this.nextRepath = 0.4;
      }
      const wp = this.path[this.pathIndex];
      if (wp && Math.hypot(wp.x - here.x, wp.z - here.z) < 0.2) this.pathIndex++;
      const next = this.path[this.pathIndex];
      // An unreachable patrol point can be skipped. Never cross the last wall to a player.
      if (!next) return this.state !== 'CHASE';
      goal = next;
    } else {
      this.nextRepath = 0;
    }
    this.facePoint(goal, dt * 10);
    const dx = goal.x - here.x, dz = goal.z - here.z;
    const step = Math.min(1, speed * dt / Math.max(0.001, Math.hypot(dx, dz)));
    const x = here.x + dx * step, z = here.z + dz * step;
    if (!this.nav) here.set(x, here.y, z);
    else {
      const next = groundedStep(this.nav, here, x, z);
      if (next) here.set(next.x, THREE.MathUtils.damp(here.y, next.y, 16, dt), next.z);
    }
    return false;
  }

  private facePoint(target: NavPoint, lerpFactor: number): void {
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    if (Math.hypot(dx, dz) < 0.01) return;
    const desired = Math.atan2(-dx, -dz);
    let diff = desired - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, lerpFactor);
  }

  private getNearestWaypointIndex(): number {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.waypoints.length; i++) {
      const wp = this.waypoints[i]!;
      const d = Math.hypot(wp.x - this.position.x, wp.z - this.position.z);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  private animateLimbs(dt: number): void {
    const mult = this.state === 'CHASE' ? 11 : this.state === 'ALERT' ? 0 : 6.5;
    if (mult === 0) return;
    this.walkPhase += dt * mult;
    const swing = Math.sin(this.walkPhase) * 0.55;
    if (this.legL) this.legL.rotation.x = swing;
    if (this.legR) this.legR.rotation.x = -swing;
    if (this.armL) this.armL.rotation.x = this.state === 'CHASE' ? 1.35 : -swing * 0.7;
    if (this.armR) this.armR.rotation.x = this.state === 'CHASE' ? 1.35 : swing * 0.7;
  }
}
