import * as THREE from 'three';
import { capsuleIntersectsAABB, type AABB, type CapsuleCollider } from '../core/Physics';
import type { GameStore } from '../state/GameStore';
import type { HazardDescriptor, LaunchPadNode } from '../world/LevelLoader';
import type { PlayerController } from '../entities/PlayerController';

interface RuntimeHazard {
  desc: HazardDescriptor;
  instanceIndex: number;
  currentPos: THREE.Vector3;
  rotationAngle: number;
  crumbleState: 'idle' | 'shaking' | 'fallen';
  crumbleTimer: number;
  collider?: AABB;
}

export interface HazardTickResult {
  hitReason: 'laser' | 'saw' | null;
  spotlightTriggered: boolean;
}

export class HazardManager {
  readonly group = new THREE.Group();
  private hazards: RuntimeHazard[] = [];
  private launchPads: LaunchPadNode[] = [];
  private crumbleColliders: AABB[] = [];

  private laserMesh: THREE.InstancedMesh | null = null;
  private laserEmitterMesh: THREE.InstancedMesh | null = null;
  private laserFloorLineMesh: THREE.InstancedMesh | null = null;
  private sawMesh: THREE.InstancedMesh | null = null;
  private sawTrackMesh: THREE.InstancedMesh | null = null;
  private spotlightMesh: THREE.InstancedMesh | null = null;
  private crumbleMesh: THREE.InstancedMesh | null = null;

  private laserBaseSize = new THREE.Vector3(1, 1, 1);
  private sawBaseSize = new THREE.Vector3(1, 1, 1);
  private spotlightBaseSize = new THREE.Vector3(1, 1, 1);
  private crumbleBaseSize = new THREE.Vector3(1, 1, 1);

  private dummy = new THREE.Object3D();
  private readonly tempLaserBox: AABB = { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
  private elapsed = 0;

  constructor(private store: GameStore) {
    this.group.name = 'hazards_root';
  }

  init(
    descriptors: HazardDescriptor[],
    launchPads: LaunchPadNode[],
    paletteMaterial: THREE.MeshStandardMaterial
  ): AABB[] {
    this.group.clear();
    this.hazards = [];
    this.crumbleColliders = [];
    this.launchPads = launchPads;

    const lasers = descriptors.filter((d) => d.kind === 'laser');
    const saws = descriptors.filter((d) => d.kind === 'saw');
    const spotlights = descriptors.filter((d) => d.kind === 'spotlight');
    const crumbles = descriptors.filter((d) => d.kind === 'crumble');

    if (lasers.length > 0) {
      this.laserBaseSize.copy(lasers[0]!.size);
      const laserMat = new THREE.MeshStandardMaterial({
        color: 0xff2255,
        emissive: 0xff2255,
        emissiveIntensity: 0.9,
        roughness: 0.45,
        metalness: 0,
      });
      this.laserMesh = new THREE.InstancedMesh(lasers[0]!.geometry, laserMat, lasers.length);
      this.laserMesh.castShadow = false;
      this.group.add(this.laserMesh);

      // Emitter housings at both ends + faint floor shadow/warning line
      const emitGeo = new THREE.BoxGeometry(0.45, 0.45, 0.45);
      const emitMat = new THREE.MeshStandardMaterial({ color: 0x334663, roughness: 0.75, metalness: 0 });
      this.laserEmitterMesh = new THREE.InstancedMesh(emitGeo, emitMat, lasers.length * 2);
      this.laserEmitterMesh.castShadow = false;

      const lineGeo = new THREE.BoxGeometry(1, 0.02, 1);
      const lineMat = new THREE.MeshStandardMaterial({
        color: 0xff2255,
        emissive: 0xff2255,
        emissiveIntensity: 0.4,
        roughness: 0.75,
        metalness: 0,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });
      this.laserFloorLineMesh = new THREE.InstancedMesh(lineGeo, lineMat, lasers.length);
      this.laserFloorLineMesh.castShadow = false;
      this.group.add(this.laserEmitterMesh, this.laserFloorLineMesh);

      lasers.forEach((desc, idx) => {
        const horiz = desc.size.x >= desc.size.z;
        const halfSpan = (horiz ? desc.size.x : desc.size.z) * 0.5;
        for (let end = 0; end < 2; end++) {
          const sign = end === 0 ? -1 : 1;
          this.dummy.position.set(
            desc.basePosition.x + (horiz ? sign * halfSpan : 0),
            desc.basePosition.y,
            desc.basePosition.z + (horiz ? 0 : sign * halfSpan)
          );
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(1, 1, 1);
          this.dummy.updateMatrix();
          this.laserEmitterMesh!.setMatrixAt(idx * 2 + end, this.dummy.matrix);
        }

        const lineW = horiz ? desc.size.x + (desc.axis === 'x' ? desc.range * 2 : 0) : 0.28;
        const lineD = horiz ? (desc.axis === 'z' ? desc.range * 2 : 0.28) : desc.size.z;
        this.dummy.position.set(desc.basePosition.x, 0.03, desc.basePosition.z);
        this.dummy.scale.set(lineW, 1, lineD);
        this.dummy.updateMatrix();
        this.laserFloorLineMesh!.setMatrixAt(idx, this.dummy.matrix);

        this.hazards.push({ desc, instanceIndex: idx, currentPos: desc.basePosition.clone(), rotationAngle: 0, crumbleState: 'idle', crumbleTimer: 0 });
      });
      this.laserEmitterMesh.instanceMatrix.needsUpdate = true;
      this.laserFloorLineMesh.instanceMatrix.needsUpdate = true;
    }

    if (saws.length > 0) {
      this.sawBaseSize.copy(saws[0]!.size);
      this.sawMesh = new THREE.InstancedMesh(saws[0]!.geometry, paletteMaterial, saws.length);
      this.sawMesh.castShadow = true;
      this.sawMesh.receiveShadow = true;

      // Floor groove tracks along saw travel paths
      const trackGeo = new THREE.BoxGeometry(1, 0.035, 1);
      const trackMat = new THREE.MeshStandardMaterial({ color: 0x1d2433, roughness: 0.75, metalness: 0 });
      this.sawTrackMesh = new THREE.InstancedMesh(trackGeo, trackMat, saws.length);
      this.sawTrackMesh.castShadow = false;
      this.group.add(this.sawMesh, this.sawTrackMesh);

      saws.forEach((desc, idx) => {
        const spanX = desc.axis === 'x' ? desc.range * 2 + 0.6 : 0.36;
        const spanZ = desc.axis === 'z' ? desc.range * 2 + 0.6 : 0.36;
        this.dummy.position.set(desc.basePosition.x, 0.02, desc.basePosition.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(spanX, 1, spanZ);
        this.dummy.updateMatrix();
        this.sawTrackMesh!.setMatrixAt(idx, this.dummy.matrix);

        this.hazards.push({ desc, instanceIndex: idx, currentPos: desc.basePosition.clone(), rotationAngle: 0, crumbleState: 'idle', crumbleTimer: 0 });
      });
      this.sawTrackMesh.instanceMatrix.needsUpdate = true;
    }

    if (spotlights.length > 0) {
      this.spotlightBaseSize.copy(spotlights[0]!.size);
      const spotMat = new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xfde047,
        emissiveIntensity: 0.6,
        roughness: 0.75,
        metalness: 0,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      this.spotlightMesh = new THREE.InstancedMesh(spotlights[0]!.geometry, spotMat, spotlights.length);
      this.spotlightMesh.castShadow = false;
      this.group.add(this.spotlightMesh);
      spotlights.forEach((desc, idx) => {
        this.hazards.push({ desc, instanceIndex: idx, currentPos: desc.basePosition.clone(), rotationAngle: 0, crumbleState: 'idle', crumbleTimer: 0 });
      });
    }

    if (crumbles.length > 0) {
      this.crumbleBaseSize.copy(crumbles[0]!.size);
      this.crumbleMesh = new THREE.InstancedMesh(crumbles[0]!.geometry, paletteMaterial, crumbles.length);
      this.crumbleMesh.castShadow = true;
      this.crumbleMesh.receiveShadow = true;
      this.group.add(this.crumbleMesh);
      crumbles.forEach((desc, idx) => {
        const collider: AABB = {
          minX: desc.basePosition.x - desc.size.x * 0.5,
          minY: desc.basePosition.y - desc.size.y * 0.5,
          minZ: desc.basePosition.z - desc.size.z * 0.5,
          maxX: desc.basePosition.x + desc.size.x * 0.5,
          maxY: desc.basePosition.y + desc.size.y * 0.5,
          maxZ: desc.basePosition.z + desc.size.z * 0.5,
          enabled: true,
        };
        this.crumbleColliders.push(collider);
        this.hazards.push({
          desc,
          instanceIndex: idx,
          currentPos: desc.basePosition.clone(),
          rotationAngle: 0,
          crumbleState: 'idle',
          crumbleTimer: 0,
          collider,
        });
      });
    }

    this.syncTransforms();
    return this.crumbleColliders;
  }

  update(dt: number, player: PlayerController): HazardTickResult {
    this.elapsed += dt;
    let hitReason: 'laser' | 'saw' | null = null;
    let spotlightTriggered = false;

    const capsule: CapsuleCollider = player.getCapsule();
    const playerVulnerable = !player.isInvulnerable();

    for (const h of this.hazards) {
      const d = h.desc;
      if (d.kind === 'laser' || d.kind === 'saw' || d.kind === 'spotlight') {
        const offset = Math.sin(this.elapsed * d.speed + d.phase) * d.range;
        h.currentPos.copy(d.basePosition);
        if (d.axis === 'x') h.currentPos.x += offset;
        else if (d.axis === 'y') h.currentPos.y += offset;
        else h.currentPos.z += offset;

        if (d.kind === 'saw') {
          h.rotationAngle += dt * d.speed * 5.0;
        }
      }

      if (d.kind === 'crumble') {
        this.updateCrumbleTile(h, dt, capsule);
      }

      if (!playerVulnerable) continue;

      if (d.kind === 'laser') {
        const box = this.tempLaserBox;
        box.minX = h.currentPos.x - d.size.x * 0.5;
        box.minY = h.currentPos.y - d.size.y * 0.5;
        box.minZ = h.currentPos.z - d.size.z * 0.5;
        box.maxX = h.currentPos.x + d.size.x * 0.5;
        box.maxY = h.currentPos.y + d.size.y * 0.5;
        box.maxZ = h.currentPos.z + d.size.z * 0.5;
        if (capsuleIntersectsAABB(capsule, box)) {
          hitReason = 'laser';
        }
      } else if (d.kind === 'saw') {
        const dx = capsule.x - h.currentPos.x;
        const dz = capsule.z - h.currentPos.z;
        const dy = capsule.y + capsule.height * 0.45 - h.currentPos.y;
        const rSum = d.radius + capsule.radius * 0.75;
        if (dx * dx + dz * dz < rSum * rSum && Math.abs(dy) < d.radius + 0.6) {
          hitReason = 'saw';
        }
      } else if (d.kind === 'spotlight' && !player.isCloaked()) {
        const dx = capsule.x - h.currentPos.x;
        const dz = capsule.z - h.currentPos.z;
        if (dx * dx + dz * dz <= d.radius * d.radius && capsule.y < 3.0) {
          spotlightTriggered = true;
        }
      }
    }

    // Check unlocked launch pads
    if (!player.isRespawning()) {
      for (const lp of this.launchPads) {
        if (!this.store.state.unlockedPads.includes(lp.padId)) continue;
        const dx = capsule.x - lp.position.x;
        const dz = capsule.z - lp.position.z;
        if (dx * dx + dz * dz <= lp.radius * lp.radius && Math.abs(capsule.y - lp.position.y) < 1.2) {
          player.applyLaunch(lp.velY, lp.velZ);
        }
      }
    }

    this.syncTransforms();
    return { hitReason, spotlightTriggered };
  }

  private updateCrumbleTile(h: RuntimeHazard, dt: number, capsule: CapsuleCollider): void {
    const col = h.collider;
    if (!col) return;

    if (h.crumbleState === 'idle') {
      const standingOnTop =
        capsule.y >= col.maxY - 0.15 &&
        capsule.y <= col.maxY + 0.2 &&
        capsule.x >= col.minX - capsule.radius * 0.5 &&
        capsule.x <= col.maxX + capsule.radius * 0.5 &&
        capsule.z >= col.minZ - capsule.radius * 0.5 &&
        capsule.z <= col.maxZ + capsule.radius * 0.5;
      if (standingOnTop) {
        h.crumbleState = 'shaking';
        h.crumbleTimer = h.desc.warningDuration;
      }
    } else if (h.crumbleState === 'shaking') {
      h.crumbleTimer -= dt;
      h.currentPos.set(
        h.desc.basePosition.x + Math.sin(this.elapsed * 45) * 0.08,
        h.desc.basePosition.y,
        h.desc.basePosition.z + Math.cos(this.elapsed * 42) * 0.08
      );
      if (h.crumbleTimer <= 0) {
        h.crumbleState = 'fallen';
        h.crumbleTimer = h.desc.respawnDuration;
        col.enabled = false;
      }
    } else {
      h.crumbleTimer -= dt;
      if (h.crumbleTimer <= 0) {
        h.crumbleState = 'idle';
        h.currentPos.copy(h.desc.basePosition);
        col.enabled = true;
      }
    }
  }

  private syncTransforms(): void {
    for (const h of this.hazards) {
      this.dummy.position.copy(h.currentPos);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1, 1);

      if (h.desc.kind === 'laser' && this.laserMesh) {
        this.dummy.scale.set(
          h.desc.size.x / Math.max(0.01, this.laserBaseSize.x),
          h.desc.size.y / Math.max(0.01, this.laserBaseSize.y),
          h.desc.size.z / Math.max(0.01, this.laserBaseSize.z)
        );
        this.dummy.updateMatrix();
        this.laserMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);
        if (this.laserEmitterMesh) {
          const horiz = h.desc.size.x >= h.desc.size.z;
          const halfSpan = (horiz ? h.desc.size.x : h.desc.size.z) * 0.5;
          for (let end = 0; end < 2; end++) {
            const sign = end === 0 ? -1 : 1;
            this.dummy.position.set(
              h.currentPos.x + (horiz ? sign * halfSpan : 0),
              h.currentPos.y,
              h.currentPos.z + (horiz ? 0 : sign * halfSpan)
            );
            this.dummy.scale.set(1, 1, 1);
            this.dummy.updateMatrix();
            this.laserEmitterMesh.setMatrixAt(h.instanceIndex * 2 + end, this.dummy.matrix);
          }
        }
      } else if (h.desc.kind === 'saw' && this.sawMesh) {
        const s = h.desc.radius / Math.max(0.01, this.sawBaseSize.y * 0.5);
        this.dummy.scale.set(s, s, s);
        if (h.desc.axis === 'x') this.dummy.rotation.z = -h.rotationAngle;
        else this.dummy.rotation.x = h.rotationAngle;
        this.dummy.updateMatrix();
        this.sawMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);
      } else if (h.desc.kind === 'spotlight' && this.spotlightMesh) {
        this.dummy.scale.set(
          h.desc.size.x / Math.max(0.01, this.spotlightBaseSize.x),
          1,
          h.desc.size.z / Math.max(0.01, this.spotlightBaseSize.z)
        );
        this.dummy.updateMatrix();
        this.spotlightMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);
      } else if (h.desc.kind === 'crumble' && this.crumbleMesh) {
        if (h.crumbleState === 'fallen') {
          this.dummy.scale.set(0.001, 0.001, 0.001);
        } else {
          this.dummy.scale.set(
            h.desc.size.x / Math.max(0.01, this.crumbleBaseSize.x),
            h.desc.size.y / Math.max(0.01, this.crumbleBaseSize.y),
            h.desc.size.z / Math.max(0.01, this.crumbleBaseSize.z)
          );
        }
        this.dummy.updateMatrix();
        this.crumbleMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);
      }
    }

    if (this.laserMesh) this.laserMesh.instanceMatrix.needsUpdate = true;
    if (this.laserEmitterMesh) this.laserEmitterMesh.instanceMatrix.needsUpdate = true;
    if (this.sawMesh) this.sawMesh.instanceMatrix.needsUpdate = true;
    if (this.spotlightMesh) this.spotlightMesh.instanceMatrix.needsUpdate = true;
    if (this.crumbleMesh) this.crumbleMesh.instanceMatrix.needsUpdate = true;
  }
}
