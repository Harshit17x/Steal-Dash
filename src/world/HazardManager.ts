import * as THREE from 'three';
import { capsuleIntersectsAABB, type AABB, type CapsuleCollider } from '../core/Physics';
import type { GameStore } from '../state/GameStore';
import type { HazardDescriptor, LaunchPadNode, ZoneId } from '../world/LevelLoader';
import type { PlayerController } from '../entities/PlayerController';

export interface RuntimeHazard {
  desc: HazardDescriptor;
  instanceIndex: number;
  currentPos: THREE.Vector3;
  rotationAngle: number;
  crumbleState: 'idle' | 'shaking' | 'fallen';
  crumbleTimer: number;
  crumblePopTimer: number;
  laserCategory: 'static' | 'sweep' | 'grid';
  laserState: 'off' | 'warmup' | 'active';
  laserScale: number;
  laserBrightness: number;
  collider?: AABB;
  culled: boolean;
}

export interface HazardTickResult {
  hitReason: 'laser' | 'saw' | null;
  hitOrigin: { x: number; y: number; z: number } | null;
  spotlightTriggered: boolean;
  nearestLaserDist: number;
  anyLaserWarmup: boolean;
}

const LASER_COLOR_HEX: Record<'static' | 'sweep' | 'grid', number> = {
  static: 0xff2244, // Red = jump it
  sweep: 0xff48b0,  // Pink = time the sweep
  grid: 0xfbbf24,   // Gold = timed Vault grid
};

const LASER_GRID_PERIOD = 3.6;
const LASER_GRID_OFF = 1.2;
const LASER_GRID_WARMUP = 0.6;

export function computeLaserHitboxHalfExtents(size: { x: number; y: number; z: number }): [number, number, number] {
  // 80% of visual thickness -> 0.4 * size half-extent
  return [size.x * 0.4, size.y * 0.4, size.z * 0.4];
}

export function evaluateLaserPulseState(
  elapsed: number,
  phase: number,
  isGrid: boolean
): { state: 'off' | 'warmup' | 'active'; scale: number; brightness: number } {
  if (!isGrid) {
    return { state: 'active', scale: 1.0, brightness: 1.0 };
  }
  const cycle = (((elapsed + phase) % LASER_GRID_PERIOD) + LASER_GRID_PERIOD) % LASER_GRID_PERIOD;
  if (cycle < LASER_GRID_OFF) {
    return { state: 'off', scale: 0, brightness: 0 };
  }
  if (cycle < LASER_GRID_OFF + LASER_GRID_WARMUP) {
    const frac = (cycle - LASER_GRID_OFF) / LASER_GRID_WARMUP;
    return { state: 'warmup', scale: 0.25 + 0.16 * frac, brightness: 0.35 + 0.25 * frac };
  }
  return { state: 'active', scale: 1.0, brightness: 1.0 };
}

export class HazardManager {
  readonly group = new THREE.Group();
  private hazards: RuntimeHazard[] = [];
  private launchPads: LaunchPadNode[] = [];
  private dynamicColliders: AABB[] = [];

  private laserMesh: THREE.InstancedMesh | null = null;
  private laserGlowMesh: THREE.InstancedMesh | null = null;
  private laserEmitterMesh: THREE.InstancedMesh | null = null;
  private laserFloorLineMesh: THREE.InstancedMesh | null = null;
  private sawMesh: THREE.InstancedMesh | null = null;
  private sawTrackMesh: THREE.InstancedMesh | null = null;
  private spotlightMesh: THREE.InstancedMesh | null = null;
  private crumbleMesh: THREE.InstancedMesh | null = null;
  private platformMesh: THREE.InstancedMesh | null = null;
  private launchRingMesh: THREE.InstancedMesh | null = null;

  private laserBaseSize = new THREE.Vector3(1, 1, 1);
  private sawBaseSize = new THREE.Vector3(1, 1, 1);
  private spotlightBaseSize = new THREE.Vector3(1, 1, 1);
  private crumbleBaseSize = new THREE.Vector3(1, 1, 1);
  private platformBaseSize = new THREE.Vector3(1, 1, 1);

  private dummy = new THREE.Object3D();
  private readonly colorTmp = new THREE.Color();
  private readonly camPosTmp = new THREE.Vector3(0, 6, 12);
  private readonly basisX = new THREE.Vector3();
  private readonly basisY = new THREE.Vector3();
  private readonly basisZ = new THREE.Vector3();
  private readonly toCam = new THREE.Vector3();
  private readonly glowMat4 = new THREE.Matrix4();
  private readonly scaleMat4 = new THREE.Matrix4();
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
    this.dynamicColliders = [];
    this.launchPads = launchPads;
    this.laserMesh = null;
    this.laserGlowMesh = null;
    this.laserEmitterMesh = null;
    this.laserFloorLineMesh = null;
    this.sawMesh = null;
    this.sawTrackMesh = null;
    this.spotlightMesh = null;
    this.crumbleMesh = null;
    this.platformMesh = null;
    this.launchRingMesh = null;

    const lasers = descriptors.filter((d) => d.kind === 'laser');
    const saws = descriptors.filter((d) => d.kind === 'saw');
    const spotlights = descriptors.filter((d) => d.kind === 'spotlight');
    const crumbles = descriptors.filter((d) => d.kind === 'crumble');
    const platforms = descriptors.filter((d) => d.kind === 'platform');

    if (lasers.length > 0) {
      this.laserBaseSize.copy(lasers[0]!.size);
      const injectInstancedEmissive = (mat: THREE.MeshStandardMaterial) => {
        mat.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
            #ifdef USE_INSTANCING_COLOR
              totalEmissiveRadiance *= vColor.rgb;
            #endif`
          );
        };
      };
      const laserMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 1.0,
        roughness: 0.4,
        metalness: 0,
      });
      injectInstancedEmissive(laserMat);
      this.laserMesh = new THREE.InstancedMesh(lasers[0]!.geometry, laserMat, lasers.length);
      this.laserMesh.castShadow = false;
      this.group.add(this.laserMesh);

      // Camera-facing additive glow billboard around each laser bar
      const glowGeo = new THREE.PlaneGeometry(1, 1);
      const glowMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 0.85,
        roughness: 0.5,
        metalness: 0,
        transparent: true,
        opacity: 0.44,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      injectInstancedEmissive(glowMat);
      this.laserGlowMesh = new THREE.InstancedMesh(glowGeo, glowMat, lasers.length);
      this.laserGlowMesh.castShadow = false;
      this.group.add(this.laserGlowMesh);

      // Emitter housings at both ends + colored floor warning line
      const emitGeo = new THREE.BoxGeometry(0.45, 0.45, 0.45);
      const emitMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 0.25,
        roughness: 0.55,
        metalness: 0.1,
      });
      injectInstancedEmissive(emitMat);
      this.laserEmitterMesh = new THREE.InstancedMesh(emitGeo, emitMat, lasers.length * 2);
      this.laserEmitterMesh.castShadow = false;

      const lineGeo = new THREE.BoxGeometry(1, 0.025, 1);
      const lineMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 0.35,
        roughness: 0.75,
        metalness: 0,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      injectInstancedEmissive(lineMat);
      this.laserFloorLineMesh = new THREE.InstancedMesh(lineGeo, lineMat, lasers.length);
      this.laserFloorLineMesh.castShadow = false;
      this.group.add(this.laserEmitterMesh, this.laserFloorLineMesh);

      lasers.forEach((desc, idx) => {
        const laserCategory: RuntimeHazard['laserCategory'] = desc.isGrid
          ? 'grid'
          : desc.speed > 0 && desc.range > 0
            ? 'sweep'
            : 'static';
        const baseHex = LASER_COLOR_HEX[laserCategory];
        this.colorTmp.setHex(baseHex);
        this.laserMesh!.setColorAt(idx, this.colorTmp);
        this.laserGlowMesh!.setColorAt(idx, this.colorTmp);
        this.laserFloorLineMesh!.setColorAt(idx, this.colorTmp);
        this.laserEmitterMesh!.setColorAt(idx * 2, this.colorTmp);
        this.laserEmitterMesh!.setColorAt(idx * 2 + 1, this.colorTmp);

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

        const lineW = horiz ? desc.size.x + (desc.axis === 'x' ? desc.range * 2 : 0) : 0.34 + (desc.axis === 'x' ? desc.range * 2 : 0);
        const lineD = horiz ? 0.34 + (desc.axis === 'z' ? desc.range * 2 : 0) : desc.size.z + (desc.axis === 'z' ? desc.range * 2 : 0);
        this.dummy.position.set(desc.basePosition.x, 0.03, desc.basePosition.z);
        this.dummy.scale.set(lineW, 1, lineD);
        this.dummy.updateMatrix();
        this.laserFloorLineMesh!.setMatrixAt(idx, this.dummy.matrix);

        this.hazards.push({
          desc,
          instanceIndex: idx,
          currentPos: desc.basePosition.clone(),
          rotationAngle: 0,
          crumbleState: 'idle',
          crumbleTimer: 0,
          crumblePopTimer: 0,
          laserCategory,
          laserState: 'active',
          laserScale: 1.0,
          laserBrightness: 1.0,
          culled: false,
        });
      });
      this.laserEmitterMesh.instanceMatrix.needsUpdate = true;
      this.laserFloorLineMesh.instanceMatrix.needsUpdate = true;
      if (this.laserMesh.instanceColor) this.laserMesh.instanceColor.needsUpdate = true;
      if (this.laserGlowMesh.instanceColor) this.laserGlowMesh.instanceColor.needsUpdate = true;
      if (this.laserFloorLineMesh.instanceColor) this.laserFloorLineMesh.instanceColor.needsUpdate = true;
      if (this.laserEmitterMesh.instanceColor) this.laserEmitterMesh.instanceColor.needsUpdate = true;
    }

    if (saws.length > 0) {
      this.sawBaseSize.copy(saws[0]!.size);
      this.sawMesh = new THREE.InstancedMesh(saws[0]!.geometry, paletteMaterial, saws.length);
      this.sawMesh.castShadow = true;
      this.sawMesh.receiveShadow = true;

      // Chunky yellow-amber floor warning tracks along saw travel paths
      const trackGeo = new THREE.BoxGeometry(1, 0.04, 1);
      const trackMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.2,
        roughness: 0.7,
        metalness: 0,
      });
      this.sawTrackMesh = new THREE.InstancedMesh(trackGeo, trackMat, saws.length);
      this.sawTrackMesh.castShadow = false;
      this.group.add(this.sawMesh, this.sawTrackMesh);

      saws.forEach((desc, idx) => {
        const spanX = desc.axis === 'x' ? desc.range * 2 + 0.8 : 0.44;
        const spanZ = desc.axis === 'z' ? desc.range * 2 + 0.8 : 0.44;
        this.dummy.position.set(desc.basePosition.x, 0.025, desc.basePosition.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(spanX, 1, spanZ);
        this.dummy.updateMatrix();
        this.sawTrackMesh!.setMatrixAt(idx, this.dummy.matrix);

        this.hazards.push({
          desc,
          instanceIndex: idx,
          currentPos: desc.basePosition.clone(),
          rotationAngle: 0,
          crumbleState: 'idle',
          crumbleTimer: 0,
          crumblePopTimer: 0,
          laserCategory: 'static',
          laserState: 'active',
          laserScale: 1,
          laserBrightness: 1,
          culled: false,
        });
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
        this.hazards.push({
          desc,
          instanceIndex: idx,
          currentPos: desc.basePosition.clone(),
          rotationAngle: 0,
          crumbleState: 'idle',
          crumbleTimer: 0,
          crumblePopTimer: 0,
          laserCategory: 'static',
          laserState: 'active',
          laserScale: 1,
          laserBrightness: 1,
          culled: false,
        });
      });
    }

    if (crumbles.length > 0) {
      this.crumbleBaseSize.copy(crumbles[0]!.size);
      this.crumbleMesh = new THREE.InstancedMesh(crumbles[0]!.geometry, paletteMaterial, crumbles.length);
      this.crumbleMesh.castShadow = true;
      this.crumbleMesh.receiveShadow = true;
      this.group.add(this.crumbleMesh);
      crumbles.forEach((desc, idx) => {
        this.colorTmp.setHex(0xffffff);
        this.crumbleMesh!.setColorAt(idx, this.colorTmp);
        const collider: AABB = {
          minX: desc.basePosition.x - desc.size.x * 0.5,
          minY: desc.basePosition.y - desc.size.y * 0.5,
          minZ: desc.basePosition.z - desc.size.z * 0.5,
          maxX: desc.basePosition.x + desc.size.x * 0.5,
          maxY: desc.basePosition.y + desc.size.y * 0.5,
          maxZ: desc.basePosition.z + desc.size.z * 0.5,
          enabled: true,
        };
        this.dynamicColliders.push(collider);
        this.hazards.push({
          desc,
          instanceIndex: idx,
          currentPos: desc.basePosition.clone(),
          rotationAngle: 0,
          crumbleState: 'idle',
          crumbleTimer: 0,
          crumblePopTimer: 0,
          laserCategory: 'static',
          laserState: 'active',
          laserScale: 1,
          laserBrightness: 1,
          collider,
          culled: false,
        });
      });
      if (this.crumbleMesh.instanceColor) this.crumbleMesh.instanceColor.needsUpdate = true;
    }

    if (platforms.length > 0) {
      this.platformBaseSize.copy(platforms[0]!.size);
      this.platformMesh = new THREE.InstancedMesh(platforms[0]!.geometry, paletteMaterial, platforms.length);
      this.platformMesh.castShadow = true;
      this.platformMesh.receiveShadow = true;
      this.group.add(this.platformMesh);
      platforms.forEach((desc, idx) => {
        const collider: AABB = {
          minX: desc.basePosition.x - desc.size.x * 0.5,
          minY: desc.basePosition.y - desc.size.y * 0.5,
          minZ: desc.basePosition.z - desc.size.z * 0.5,
          maxX: desc.basePosition.x + desc.size.x * 0.5,
          maxY: desc.basePosition.y + desc.size.y * 0.5,
          maxZ: desc.basePosition.z + desc.size.z * 0.5,
          enabled: true,
        };
        this.dynamicColliders.push(collider);
        this.hazards.push({
          desc,
          instanceIndex: idx,
          currentPos: desc.basePosition.clone(),
          rotationAngle: 0,
          crumbleState: 'idle',
          crumbleTimer: 0,
          crumblePopTimer: 0,
          laserCategory: 'static',
          laserState: 'active',
          laserScale: 1,
          laserBrightness: 1,
          collider,
          culled: false,
        });
      });
    }

    if (launchPads.length > 0) {
      const ringGeo = new THREE.RingGeometry(1.4, 2.0, 20);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.8,
        roughness: 0.4,
        metalness: 0,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.launchRingMesh = new THREE.InstancedMesh(ringGeo, ringMat, launchPads.length);
      this.launchRingMesh.castShadow = false;
      this.launchRingMesh.visible = false;
      this.group.add(this.launchRingMesh);
    }

    this.syncTransforms();
    return this.dynamicColliders;
  }

  update(
    dt: number,
    player: PlayerController,
    activeZones?: Record<ZoneId, boolean>,
    cameraPos?: THREE.Vector3
  ): HazardTickResult {
    this.elapsed += dt;
    if (cameraPos) this.camPosTmp.copy(cameraPos);
    let hitReason: 'laser' | 'saw' | null = null;
    let hitOrigin: { x: number; y: number; z: number } | null = null;
    let spotlightTriggered = false;
    let nearestLaserDist = Infinity;
    let anyLaserWarmup = false;

    const capsule: CapsuleCollider = player.getCapsule();
    const playerVulnerable = !player.isInvulnerable();

    for (const h of this.hazards) {
      const d = h.desc;
      const zoneActive = !activeZones || activeZones[d.zone ?? 'hub'] !== false;
      h.culled = !zoneActive;
      if (!zoneActive) {
        if (h.collider) h.collider.enabled = false;
        continue;
      }
      if (h.collider && d.kind === 'platform') {
        h.collider.enabled = true;
      }

      if (d.kind === 'platform' && h.collider) {
        const prevX = h.currentPos.x;
        const prevY = h.currentPos.y;
        const prevZ = h.currentPos.z;
        const offset = Math.sin(this.elapsed * d.speed + d.phase) * d.range;
        h.currentPos.copy(d.basePosition);
        if (d.axis === 'x') h.currentPos.x += offset;
        else if (d.axis === 'y') h.currentPos.y += offset;
        else h.currentPos.z += offset;

        const dx = h.currentPos.x - prevX;
        const dy = h.currentPos.y - prevY;
        const dz = h.currentPos.z - prevZ;
        const col = h.collider;
        const onTop =
          capsule.y >= col.maxY - 0.18 &&
          capsule.y <= col.maxY + 0.25 &&
          capsule.x >= col.minX - capsule.radius * 0.5 &&
          capsule.x <= col.maxX + capsule.radius * 0.5 &&
          capsule.z >= col.minZ - capsule.radius * 0.5 &&
          capsule.z <= col.maxZ + capsule.radius * 0.5;
        if (onTop) {
          player.position.x += dx;
          player.position.y += dy;
          player.position.z += dz;
          player.group.position.x += dx;
          player.group.position.y += dy;
          player.group.position.z += dz;
        }
        col.minX = h.currentPos.x - d.size.x * 0.5;
        col.minY = h.currentPos.y - d.size.y * 0.5;
        col.minZ = h.currentPos.z - d.size.z * 0.5;
        col.maxX = h.currentPos.x + d.size.x * 0.5;
        col.maxY = h.currentPos.y + d.size.y * 0.5;
        col.maxZ = h.currentPos.z + d.size.z * 0.5;
        continue;
      }

      if (d.kind === 'laser' || d.kind === 'saw' || d.kind === 'spotlight') {
        const offset = Math.sin(this.elapsed * d.speed + d.phase) * d.range;
        h.currentPos.copy(d.basePosition);
        if (d.axis === 'x') h.currentPos.x += offset;
        else if (d.axis === 'y') h.currentPos.y += offset;
        else h.currentPos.z += offset;

        if (d.kind === 'saw') {
          h.rotationAngle += dt * d.speed * 5.0;
        } else if (d.kind === 'laser') {
          const pulse = evaluateLaserPulseState(this.elapsed, d.phase, h.laserCategory === 'grid');
          h.laserState = pulse.state;
          h.laserScale = pulse.scale;
          h.laserBrightness = pulse.brightness;
          if (pulse.state === 'warmup') anyLaserWarmup = true;
          const dist = Math.hypot(
            player.position.x - h.currentPos.x,
            player.position.y - h.currentPos.y,
            player.position.z - h.currentPos.z
          );
          if (dist < nearestLaserDist) nearestLaserDist = dist;
        }
      }

      if (d.kind === 'crumble') {
        if (h.collider && h.crumbleState === 'idle') {
          h.collider.enabled = true;
        }
        this.updateCrumbleTile(h, dt, capsule);
      }

      if (!playerVulnerable) continue;

      if (d.kind === 'laser' && h.laserState === 'active') {
        const [hx, hy, hz] = computeLaserHitboxHalfExtents(d.size);
        const box = this.tempLaserBox;
        box.minX = h.currentPos.x - hx;
        box.minY = h.currentPos.y - hy;
        box.minZ = h.currentPos.z - hz;
        box.maxX = h.currentPos.x + hx;
        box.maxY = h.currentPos.y + hy;
        box.maxZ = h.currentPos.z + hz;
        if (capsuleIntersectsAABB(capsule, box)) {
          hitReason = 'laser';
          hitOrigin = { x: h.currentPos.x, y: h.currentPos.y, z: h.currentPos.z };
        }
      } else if (d.kind === 'saw') {
        const dx = capsule.x - h.currentPos.x;
        const dz = capsule.z - h.currentPos.z;
        const dy = capsule.y + capsule.height * 0.45 - h.currentPos.y;
        const rSum = d.radius + capsule.radius * 0.75;
        if (dx * dx + dz * dz < rSum * rSum && Math.abs(dy) < d.radius + 0.6) {
          hitReason = 'saw';
          hitOrigin = { x: h.currentPos.x, y: h.currentPos.y, z: h.currentPos.z };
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
        if (lp.padId && !this.store.state.unlockedPads.includes(lp.padId)) continue;
        const dx = capsule.x - lp.position.x;
        const dz = capsule.z - lp.position.z;
        if (dx * dx + dz * dz <= lp.radius * lp.radius && Math.abs(capsule.y - lp.position.y) < 1.2) {
          player.applyLaunch(lp.velY, lp.velZ, lp.velX);
        }
      }
    }

    if (this.launchRingMesh) {
      const flying = player.isLaunched();
      this.launchRingMesh.visible = flying;
      if (flying) {
        const tApprox = 0.85;
        for (let i = 0; i < this.launchPads.length; i++) {
          const lp = this.launchPads[i]!;
          const ringPulse = 1 + Math.sin(this.elapsed * 10) * 0.16;
          this.dummy.position.set(
            lp.position.x + lp.velX * tApprox,
            0.06,
            lp.position.z + lp.velZ * tApprox
          );
          this.dummy.rotation.set(0, this.elapsed * 2.5, 0);
          this.dummy.scale.setScalar(ringPulse);
          this.dummy.updateMatrix();
          this.launchRingMesh.setMatrixAt(i, this.dummy.matrix);
        }
        this.launchRingMesh.instanceMatrix.needsUpdate = true;
      }
    }

    this.syncTransforms();
    return { hitReason, hitOrigin, spotlightTriggered, nearestLaserDist, anyLaserWarmup };
  }

  private updateCrumbleTile(h: RuntimeHazard, dt: number, capsule: CapsuleCollider): void {
    const col = h.collider;
    if (!col) return;

    if (h.crumblePopTimer > 0) {
      h.crumblePopTimer = Math.max(0, h.crumblePopTimer - dt);
    }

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
        h.crumblePopTimer = 0.24;
        h.currentPos.copy(h.desc.basePosition);
        col.enabled = true;
      }
    }
  }

  private syncTransforms(): void {
    let laserColorDirty = false;
    let crumbleColorDirty = false;
    for (const h of this.hazards) {
      this.dummy.position.copy(h.currentPos);
      this.dummy.rotation.set(0, 0, 0);
      if (h.culled) {
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        if (h.desc.kind === 'laser' && this.laserMesh) {
          this.laserMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);
          if (this.laserGlowMesh) this.laserGlowMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);
          if (this.laserEmitterMesh) {
            this.laserEmitterMesh.setMatrixAt(h.instanceIndex * 2, this.dummy.matrix);
            this.laserEmitterMesh.setMatrixAt(h.instanceIndex * 2 + 1, this.dummy.matrix);
          }
        } else if (h.desc.kind === 'saw' && this.sawMesh) {
          this.sawMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);
        } else if (h.desc.kind === 'spotlight' && this.spotlightMesh) {
          this.spotlightMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);
        } else if (h.desc.kind === 'crumble' && this.crumbleMesh) {
          this.crumbleMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);
        } else if (h.desc.kind === 'platform' && this.platformMesh) {
          this.platformMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);
        }
        continue;
      }

      this.dummy.scale.set(1, 1, 1);

      if (h.desc.kind === 'laser' && this.laserMesh) {
        const horiz = h.desc.size.x >= h.desc.size.z;
        const beamS = h.laserScale;
        const sx = (h.desc.size.x / Math.max(0.01, this.laserBaseSize.x)) * (horiz ? 1 : beamS);
        const sy = (h.desc.size.y / Math.max(0.01, this.laserBaseSize.y)) * beamS;
        const sz = (h.desc.size.z / Math.max(0.01, this.laserBaseSize.z)) * (horiz ? beamS : 1);
        this.dummy.scale.set(sx * (beamS > 0 ? 1 : 0), sy, sz * (beamS > 0 ? 1 : 0));
        this.dummy.updateMatrix();
        this.laserMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);

        if (h.laserCategory === 'grid') {
          this.colorTmp.setHex(LASER_COLOR_HEX[h.laserCategory]).multiplyScalar(h.laserBrightness);
          this.laserMesh.setColorAt(h.instanceIndex, this.colorTmp);
          if (this.laserGlowMesh) this.laserGlowMesh.setColorAt(h.instanceIndex, this.colorTmp);
          laserColorDirty = true;
        }

        if (this.laserGlowMesh) {
          if (beamS <= 0.01) {
            this.dummy.scale.set(0, 0, 0);
            this.dummy.updateMatrix();
            this.laserGlowMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);
          } else {
            const length = horiz ? h.desc.size.x : h.desc.size.z;
            const glowW = (h.laserState === 'warmup' ? 0.34 : 0.78);
            this.basisX.set(horiz ? 1 : 0, 0, horiz ? 0 : 1);
            this.toCam.copy(this.camPosTmp).sub(h.currentPos);
            if (this.toCam.lengthSq() < 1e-4) this.toCam.set(0, 0.5, 0.86);
            this.toCam.normalize();
            this.basisY.crossVectors(this.toCam, this.basisX);
            if (this.basisY.lengthSq() < 1e-5) this.basisY.set(0, 1, 0);
            this.basisY.normalize();
            this.basisZ.crossVectors(this.basisX, this.basisY).normalize();
            this.glowMat4.makeBasis(this.basisX, this.basisY, this.basisZ);
            this.scaleMat4.makeScale(length, glowW, 1);
            this.glowMat4.multiply(this.scaleMat4);
            this.glowMat4.setPosition(h.currentPos);
            this.laserGlowMesh.setMatrixAt(h.instanceIndex, this.glowMat4);
          }
        }

        if (this.laserEmitterMesh) {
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
          let popS = 1.0;
          if (h.crumblePopTimer > 0) {
            const p = 1 - h.crumblePopTimer / 0.24;
            popS = p < 0.7 ? 0.25 + (p / 0.7) * 0.87 : 1.12 - ((p - 0.7) / 0.3) * 0.12;
          }
          this.dummy.scale.set(
            (h.desc.size.x / Math.max(0.01, this.crumbleBaseSize.x)) * popS,
            (h.desc.size.y / Math.max(0.01, this.crumbleBaseSize.y)) * popS,
            (h.desc.size.z / Math.max(0.01, this.crumbleBaseSize.z)) * popS
          );
        }
        this.dummy.updateMatrix();
        this.crumbleMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);
        this.colorTmp.setHex(h.crumbleState === 'shaking' ? 0xf97316 : 0xffffff);
        this.crumbleMesh.setColorAt(h.instanceIndex, this.colorTmp);
        crumbleColorDirty = true;
      } else if (h.desc.kind === 'platform' && this.platformMesh) {
        this.dummy.scale.set(
          h.desc.size.x / Math.max(0.01, this.platformBaseSize.x),
          h.desc.size.y / Math.max(0.01, this.platformBaseSize.y),
          h.desc.size.z / Math.max(0.01, this.platformBaseSize.z)
        );
        this.dummy.updateMatrix();
        this.platformMesh.setMatrixAt(h.instanceIndex, this.dummy.matrix);
      }
    }

    if (this.laserMesh) {
      this.laserMesh.instanceMatrix.needsUpdate = true;
      if (laserColorDirty && this.laserMesh.instanceColor) this.laserMesh.instanceColor.needsUpdate = true;
    }
    if (this.laserGlowMesh) {
      this.laserGlowMesh.instanceMatrix.needsUpdate = true;
      if (laserColorDirty && this.laserGlowMesh.instanceColor) this.laserGlowMesh.instanceColor.needsUpdate = true;
    }
    if (this.laserEmitterMesh) this.laserEmitterMesh.instanceMatrix.needsUpdate = true;
    if (this.sawMesh) this.sawMesh.instanceMatrix.needsUpdate = true;
    if (this.spotlightMesh) this.spotlightMesh.instanceMatrix.needsUpdate = true;
    if (this.crumbleMesh) {
      this.crumbleMesh.instanceMatrix.needsUpdate = true;
      if (crumbleColorDirty && this.crumbleMesh.instanceColor) this.crumbleMesh.instanceColor.needsUpdate = true;
    }
    if (this.platformMesh) this.platformMesh.instanceMatrix.needsUpdate = true;
  }
}
