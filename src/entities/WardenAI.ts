import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import { pointInsideAABB, type AABB } from '../core/Physics';
import type { GameStore } from '../state/GameStore';
import { PLAYER_BASE_SPEED, type PlayerController } from './PlayerController';

export type WardenState = 'PATROL' | 'ALERT' | 'CHASE' | 'RETURN';

const VISION_RANGE = 18.5;
const VISION_COS_HALF_ANGLE = Math.cos((55 * Math.PI) / 180);
const ALERT_DURATION = 0.45;
const CATCH_RADIUS = 1.95;

const WARDEN_OUTLINE_MAT = new THREE.MeshBasicMaterial({
  color: 0x1d2433,
  side: THREE.BackSide,
});

export class WardenAI {
  readonly group = new THREE.Group();
  readonly position = new THREE.Vector3(0, 0, -34);

  private state: WardenState = 'PATROL';
  private waypoints: THREE.Vector3[] = [];
  private wpIndex = 0;
  private yaw = 0;
  private alertTimer = 0;
  private walkPhase = 0;
  private armL: THREE.Object3D | null = null;
  private armR: THREE.Object3D | null = null;
  private legL: THREE.Object3D | null = null;
  private legR: THREE.Object3D | null = null;
  private eyeMat: THREE.MeshBasicMaterial;
  private flashlightMat: THREE.MeshBasicMaterial;

  constructor(private store: GameStore, private bus: EventBus) {
    this.group.name = 'warden_root';

    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb020 });
    this.flashlightMat = new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  init(
    parts: Map<string, THREE.Mesh>,
    waypoints: THREE.Vector3[],
    paletteMaterial: THREE.MeshStandardMaterial
  ): void {
    this.waypoints = waypoints.length > 0 ? waypoints : [new THREE.Vector3(0, 0, -40)];
    this.position.copy(this.waypoints[0]!);
    this.group.position.copy(this.position);

    for (const child of [...this.group.children]) {
      if (child.name.startsWith('warden_')) {
        this.group.remove(child);
      }
    }

    const addOutline = (mesh: THREE.Mesh, scale = 1.05) => {
      const outline = new THREE.Mesh(mesh.geometry, WARDEN_OUTLINE_MAT);
      outline.scale.setScalar(scale);
      mesh.add(outline);
    };

    for (const [name, mesh] of parts.entries()) {
      const mat: THREE.Material = name === 'warden_eye' ? this.eyeMat : paletteMaterial;
      const clone = new THREE.Mesh(mesh.geometry, mat);
      clone.position.copy(mesh.position);
      clone.castShadow = true;
      clone.name = name;

      if (name === 'warden_eye') {
        this.group.add(clone);
      } else if (name === 'warden_head') {
        addOutline(clone, 1.05);
        // Attach downward-angled flashlight beam cone to head
        const beamGeo = new THREE.ConeGeometry(1.6, 8.2, 12, 1, true);
        beamGeo.translate(0, -4.1, 0);
        beamGeo.rotateX(-Math.PI * 0.62);
        const beam = new THREE.Mesh(beamGeo, this.flashlightMat);
        beam.name = 'warden_flashlight_beam';
        beam.position.set(0, 0.2, -0.75);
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
        position: { x: this.position.x, y: this.position.y + 5.8, z: this.position.z },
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
    spotlightTriggered: boolean
  ): boolean {
    const playerInSafeHub = pointInsideAABB(
      player.position.x,
      player.position.y,
      player.position.z,
      safeZone
    );
    const playerInZone3 = player.position.z <= -27.5 && !player.isRespawning();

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
        const lookTarget = decoyPosition ?? player.position;
        this.facePoint(lookTarget, dt * 10);
        this.alertTimer -= dt;
        if (this.alertTimer <= 0) {
          this.setState('CHASE');
        }
        break;
      }

      case 'CHASE': {
        if (!decoyPosition && (playerInSafeHub || player.isCloaked() || player.isRespawning())) {
          this.setState('RETURN');
          break;
        }

        const chaseTarget = decoyPosition ?? player.position;
        // Stop at Safe Hub laser boundary
        const clampedTarget = new THREE.Vector3(
          chaseTarget.x,
          0,
          Math.min(chaseTarget.z, safeZone.minZ - 1.2)
        );
        this.moveToward(clampedTarget, PLAYER_BASE_SPEED * 1.15, dt);

        if (!decoyPosition && !player.isCloaked() && !player.isInvulnerable()) {
          const dist = Math.hypot(
            player.position.x - this.position.x,
            player.position.z - this.position.z
          );
          if (dist <= CATCH_RADIUS && Math.abs(player.position.y - this.position.y) < 3.0) {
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
    return caughtPlayer;
  }

  private checkVisionCone(targetPos: THREE.Vector3): boolean {
    const dx = targetPos.x - this.position.x;
    const dz = targetPos.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > VISION_RANGE || dist < 0.001) return false;

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
    return dot >= VISION_COS_HALF_ANGLE;
  }

  private moveToward(target: THREE.Vector3, speed: number, dt: number): boolean {
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.4) return true;

    this.facePoint(target, dt * 10);
    const step = Math.min(dist, speed * dt);
    this.position.x += (dx / dist) * step;
    this.position.z += (dz / dist) * step;
    return false;
  }

  private facePoint(target: THREE.Vector3, lerpFactor: number): void {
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
