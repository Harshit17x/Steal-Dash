import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EventBus, HeldLoot } from '../core/EventBus';
import { getEffectiveCashPerSec, MUTATIONS, RARITY_COLORS, RELIC_BY_ID } from '../data/lootConfig';
import {
  getUnlockedPedestalIndices,
  isPadAvailable,
  TYCOON_PADS,
  TYCOON_PAD_BY_ID,
} from '../data/tycoonConfig';
import type { GameStore } from '../state/GameStore';
import type { BuildGroup, PadNode, PedestalNode } from '../world/LevelLoader';
import type { PlayerController } from '../entities/PlayerController';

interface ActiveBuildAnim {
  group: THREE.Group;
  elapsed: number;
  duration: number;
}

export interface SwapEvaluation {
  canPlace: boolean;
  isSwap: boolean;
  replacedCashPerSec: number;
  instantBonus: number;
}

export function evaluatePedestalPlacement(
  existingEntry: { relicId: string; mutation: 'normal' | 'golden' | 'diamond' | 'rainbow' } | undefined,
  heldLoot: HeldLoot
): SwapEvaluation {
  if (!existingEntry) {
    return { canPlace: true, isSwap: false, replacedCashPerSec: 0, instantBonus: 0 };
  }
  const existingRate = getEffectiveCashPerSec(existingEntry.relicId, existingEntry.mutation);
  if (heldLoot.effectiveCashPerSec > existingRate) {
    return {
      canPlace: true,
      isSwap: true,
      replacedCashPerSec: existingRate,
      instantBonus: existingRate * 10,
    };
  }
  return { canPlace: false, isSwap: false, replacedCashPerSec: existingRate, instantBonus: 0 };
}

export class TycoonSystem {
  readonly group = new THREE.Group();

  private pads = new Map<string, PadNode>();
  private builds = new Map<string, BuildGroup>();
  private pedestals: PedestalNode[] = [];
  private relicGeometries = new Map<string, THREE.BufferGeometry>();
  private paletteMaterial: THREE.MeshStandardMaterial | null = null;

  private padMesh: THREE.InstancedMesh | null = null;
  private padOrder: string[] = [];
  private pedestalRelicMeshes = new Map<number, THREE.Mesh>();
  private buildAnimations: ActiveBuildAnim[] = [];
  private dummy = new THREE.Object3D();
  private colorTmp = new THREE.Color();
  private prevPadColorState: number[] = [];
  private elapsed = 0;

  private purchaseCooldown = 0;
  private placeCooldown = 0;

  constructor(private store: GameStore, private bus: EventBus) {
    this.group.name = 'tycoon_root';
    this.bus.on('REBIRTH_TRIGGERED', () => this.syncStateToWorld(false));
    this.bus.on('RAID_STARTED', () => this.syncStateToWorld(false));
    this.bus.on('RAID_RESOLVED', () => this.syncStateToWorld(false));
  }

  init(
    pads: Map<string, PadNode>,
    builds: Map<string, BuildGroup>,
    pedestals: PedestalNode[],
    relicGeometries: Map<string, THREE.BufferGeometry>,
    paletteMaterial: THREE.MeshStandardMaterial
  ): void {
    this.group.clear();
    this.pads = pads;
    this.builds = builds;
    this.pedestals = pedestals;
    this.relicGeometries = relicGeometries;
    this.paletteMaterial = paletteMaterial;
    this.pedestalRelicMeshes.clear();
    this.buildAnimations = [];

    this.padOrder = TYCOON_PADS.map((p) => p.id).filter((id) => pads.has(id));
    if (this.padOrder.length > 0) {
      const innerGeo = new THREE.BoxGeometry(1.68, 0.16, 1.68);
      const rimGeo = new THREE.BoxGeometry(2.04, 0.1, 2.04);
      const fillVC = (geo: THREE.BufferGeometry, v: number) => {
        const count = geo.attributes.position!.count;
        const arr = new Float32Array(count * 3).fill(v);
        geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      };
      fillVC(innerGeo, 1.0);
      fillVC(rimGeo, 0.45);
      const mergedPad = mergeGeometries([innerGeo, rimGeo], false) ?? innerGeo;
      innerGeo.dispose();
      rimGeo.dispose();

      const padMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 0.14,
        vertexColors: true,
        roughness: 0.75,
        metalness: 0,
      });
      this.padMesh = new THREE.InstancedMesh(mergedPad, padMat, this.padOrder.length);
      this.padMesh.castShadow = false;
      this.padMesh.receiveShadow = true;
      this.prevPadColorState = new Array(this.padOrder.length).fill(-1);
      this.group.add(this.padMesh);
    }

    // Create placeholder relic slots above pedestals
    const defaultGeo = relicGeometries.values().next().value ?? new THREE.BoxGeometry(0.55, 0.55, 0.55);
    for (const ped of pedestals) {
      const mesh = new THREE.Mesh(defaultGeo, paletteMaterial);
      mesh.position.set(ped.position.x, ped.topY + 0.55, ped.position.z);
      mesh.visible = false;
      mesh.castShadow = true;
      this.group.add(mesh);
      this.pedestalRelicMeshes.set(ped.slotIndex, mesh);
    }

    this.syncStateToWorld(false);
  }

  syncStateToWorld(animateNewBuilds = false): void {
    const unlocked = new Set(this.store.state.unlockedPads);
    const unlockedPedestals = getUnlockedPedestalIndices(this.store.state.unlockedPads);

    // Sync builds & colliders
    for (const [padId, bg] of this.builds.entries()) {
      const isBought = unlocked.has(padId);
      for (const col of bg.colliders) {
        col.enabled = isBought;
      }
      if (!isBought) {
        bg.root.visible = false;
        bg.root.scale.set(0.001, 0.001, 0.001);
      } else if (!bg.root.visible) {
        bg.root.visible = true;
        if (animateNewBuilds) {
          this.buildAnimations.push({ group: bg.root, elapsed: 0, duration: 0.48 });
        } else {
          bg.root.scale.set(1, 1, 1);
        }
      }
    }

    // Sync pedestals visibility & placed relics
    for (const ped of this.pedestals) {
      const isPedUnlocked = unlockedPedestals.has(ped.slotIndex);
      ped.mesh.visible = isPedUnlocked;

      const placed = this.store.state.pedestals.find((p) => p.slotIndex === ped.slotIndex);
      const relicMesh = this.pedestalRelicMeshes.get(ped.slotIndex);
      if (relicMesh) {
        if (isPedUnlocked && placed) {
          const cfg = RELIC_BY_ID[placed.relicId];
          const geo = cfg ? this.relicGeometries.get(cfg.meshName) : undefined;
          if (geo) relicMesh.geometry = geo;
          if (this.paletteMaterial) relicMesh.material = this.paletteMaterial;
          relicMesh.scale.setScalar(placed.mutation === 'normal' ? 1.0 : 1.15);
          relicMesh.visible = true;
        } else {
          relicMesh.visible = false;
        }
      }
    }

    this.syncPadInstances();
  }

  update(dt: number, player: PlayerController): void {
    this.elapsed += dt;
    if (this.purchaseCooldown > 0) this.purchaseCooldown = Math.max(0, this.purchaseCooldown - dt);
    if (this.placeCooldown > 0) this.placeCooldown = Math.max(0, this.placeCooldown - dt);

    // Animate bouncy scale-in builds
    for (let i = this.buildAnimations.length - 1; i >= 0; i--) {
      const anim = this.buildAnimations[i]!;
      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);
      // Overshoot bounce curve
      const s = t < 0.7 ? (t / 0.7) * 1.16 : 1.16 - ((t - 0.7) / 0.3) * 0.16;
      anim.group.scale.set(s, s, s);
      if (t >= 1) {
        anim.group.scale.set(1, 1, 1);
        this.buildAnimations.splice(i, 1);
      }
    }

    // Rotate placed pedestal relics
    for (const ped of this.pedestals) {
      const mesh = this.pedestalRelicMeshes.get(ped.slotIndex);
      if (mesh && mesh.visible) {
        mesh.rotation.y += dt * 1.5;
        mesh.position.y = ped.topY + 0.55 + Math.sin(this.elapsed * 2.4 + ped.slotIndex) * 0.08;
      }
    }

    // Pad purchases
    if (!player.isRespawning() && this.purchaseCooldown <= 0) {
      for (const padId of this.padOrder) {
        if (!isPadAvailable(padId, this.store.state.unlockedPads)) continue;
        const padNode = this.pads.get(padId);
        const padCfg = TYCOON_PAD_BY_ID[padId];
        if (!padNode || !padCfg) continue;

        const dx = player.position.x - padNode.position.x;
        const dz = player.position.z - padNode.position.z;
        const dy = Math.abs(player.position.y - padNode.position.y);
        if (dx * dx + dz * dz <= 1.35 * 1.35 && dy <= 1.4) {
          if (this.store.spendCash(padCfg.cost)) {
            this.store.unlockPad(padId);
            this.purchaseCooldown = 0.25;
            this.syncStateToWorld(true);
            this.bus.emit('PAD_PURCHASED', {
              padId,
              cost: padCfg.cost,
              position: { x: padNode.position.x, y: padNode.position.y, z: padNode.position.z },
            });
            this.bus.emit('FLOATING_TEXT_REQUEST', {
              text: `${padCfg.label.toUpperCase()}!`,
              color: '#22c55e',
              position: { x: padNode.position.x, y: padNode.position.y + 1.8, z: padNode.position.z },
              scale: 1.2,
            });
            this.bus.emit('PARTICLE_BURST', {
              color: 0x22c55e,
              count: 14,
              position: { x: padNode.position.x, y: padNode.position.y + 0.6, z: padNode.position.z },
            });
            break;
          }
        }
      }
    }

    // Pedestal placement & smart swap
    if (this.store.heldLoot && !player.isRespawning() && this.placeCooldown <= 0) {
      const unlockedPedestals = getUnlockedPedestalIndices(this.store.state.unlockedPads);
      for (const ped of this.pedestals) {
        if (!unlockedPedestals.has(ped.slotIndex)) continue;
        const dx = player.position.x - ped.position.x;
        const dz = player.position.z - ped.position.z;
        const dy = Math.abs(player.position.y - ped.position.y);
        if (dx * dx + dz * dz <= 1.45 * 1.45 && dy <= 1.8) {
          const existing = this.store.state.pedestals.find((p) => p.slotIndex === ped.slotIndex);
          const evalResult = evaluatePedestalPlacement(existing, this.store.heldLoot);
          if (!evalResult.canPlace) continue;

          const placedLoot = this.store.heldLoot;
          const isFirstMythic =
            placedLoot.rarity === 'mythic' && !this.store.firstMythicPlacedCelebrated;
          if (isFirstMythic) {
            this.store.firstMythicPlacedCelebrated = true;
          }

          this.store.setPedestal(ped.slotIndex, placedLoot.relicId, placedLoot.mutation);
          this.store.heldLoot = null;
          if (evalResult.instantBonus > 0) {
            this.store.addCash(evalResult.instantBonus);
          } else {
            this.store.notify();
          }

          this.placeCooldown = 0.25;
          this.syncStateToWorld(false);

          const color = RARITY_COLORS[placedLoot.rarity];
          this.bus.emit('LOOT_PLACED', {
            slotIndex: ped.slotIndex,
            loot: placedLoot,
            swappedBonus: evalResult.instantBonus,
            isFirstMythic,
            position: { x: ped.position.x, y: ped.topY, z: ped.position.z },
          });
          this.bus.emit('FLOATING_TEXT_REQUEST', {
            text:
              evalResult.instantBonus > 0
                ? `SWAP +$${Math.round(evalResult.instantBonus)}!`
                : `+$${placedLoot.effectiveCashPerSec}/s`,
            color: evalResult.instantBonus > 0 ? MUTATIONS.golden.color : color,
            position: { x: ped.position.x, y: ped.topY + 1.4, z: ped.position.z },
            scale: placedLoot.rarity === 'mythic' ? 1.4 : 1.15,
          });
          this.bus.emit('PARTICLE_BURST', {
            color: new THREE.Color(color).getHex(),
            count: placedLoot.rarity === 'mythic' ? 24 : 12,
            position: { x: ped.position.x, y: ped.topY + 0.6, z: ped.position.z },
          });
          this.bus.emit('SAVE_REQUESTED', { immediate: true });
          break;
        }
      }
    }

    this.syncPadInstances();
  }

  getVisiblePads(): Array<{
    id: string;
    label: string;
    cost: number;
    position: THREE.Vector3;
    affordable: boolean;
    progress: number;
  }> {
    const res: Array<{
      id: string;
      label: string;
      cost: number;
      position: THREE.Vector3;
      affordable: boolean;
      progress: number;
    }> = [];
    for (const padId of this.padOrder) {
      if (!isPadAvailable(padId, this.store.state.unlockedPads)) continue;
      const node = this.pads.get(padId);
      const cfg = TYCOON_PAD_BY_ID[padId];
      if (!node || !cfg) continue;
      res.push({
        id: padId,
        label: cfg.label,
        cost: cfg.cost,
        position: node.position,
        affordable: this.store.state.cash >= cfg.cost,
        progress: Math.max(0, Math.min(1, this.store.state.cash / cfg.cost)),
      });
    }
    return res;
  }

  getPedestalPosition(slotIndex: number): THREE.Vector3 | null {
    const ped = this.pedestals.find((p) => p.slotIndex === slotIndex);
    return ped ? ped.position.clone() : null;
  }

  getPadPosition(padId: string): THREE.Vector3 | null {
    const pad = this.pads.get(padId);
    return pad ? pad.position.clone() : null;
  }

  private syncPadInstances(): void {
    if (!this.padMesh) return;
    const pulse = 1 + Math.sin(this.elapsed * 4.5) * 0.05;
    const bob = Math.max(0, Math.sin(this.elapsed * 4.5)) * 0.06;
    let colorChanged = false;

    this.padOrder.forEach((padId, idx) => {
      const node = this.pads.get(padId);
      const cfg = TYCOON_PAD_BY_ID[padId];
      const available = isPadAvailable(padId, this.store.state.unlockedPads);
      if (!node || !cfg || !available) {
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.set(0.001, 0.001, 0.001);
        this.dummy.updateMatrix();
        this.padMesh!.setMatrixAt(idx, this.dummy.matrix);
        this.prevPadColorState[idx] = -1;
        return;
      }

      const affordable = this.store.state.cash >= cfg.cost;
      const yLift = affordable ? bob : 0;
      this.dummy.position.set(node.position.x, node.position.y + yLift, node.position.z);
      this.dummy.scale.set(affordable ? pulse : 0.96, 1, affordable ? pulse : 0.96);
      this.dummy.updateMatrix();
      this.padMesh!.setMatrixAt(idx, this.dummy.matrix);

      const stateCode = affordable ? 1 : 0;
      if (this.prevPadColorState[idx] !== stateCode) {
        this.prevPadColorState[idx] = stateCode;
        this.colorTmp.set(affordable ? 0x3ddc5f : 0x7ab4ff);
        this.padMesh!.setColorAt(idx, this.colorTmp);
        colorChanged = true;
      }
    });

    this.padMesh.instanceMatrix.needsUpdate = true;
    if (colorChanged && this.padMesh.instanceColor) this.padMesh.instanceColor.needsUpdate = true;
  }
}
