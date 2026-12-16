import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import { GADGET_BY_ID, type GadgetId } from '../data/gadgetConfig';
import type { GameStore } from '../state/GameStore';
import type { GrappleNode } from '../world/LevelLoader';
import type { PlayerController } from '../entities/PlayerController';

export class GadgetSystem {
  readonly group = new THREE.Group();

  private grappleNodes: GrappleNode[] = [];
  private decoyMesh: THREE.Mesh;
  private decoyPosition = new THREE.Vector3();
  private decoyRemaining = 0;

  constructor(private store: GameStore, private bus: EventBus) {
    this.group.name = 'gadgets_root';

    const decoyGeo = new THREE.BoxGeometry(0.8, 1.8, 0.55);
    decoyGeo.translate(0, 0.9, 0);
    const decoyMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.65,
      wireframe: false,
    });
    this.decoyMesh = new THREE.Mesh(decoyGeo, decoyMat);
    this.decoyMesh.visible = false;
    this.group.add(this.decoyMesh);
  }

  init(grappleNodes: GrappleNode[]): void {
    this.grappleNodes = grappleNodes;
    this.decoyRemaining = 0;
    this.decoyMesh.visible = false;
  }

  getActiveDecoyPosition(): THREE.Vector3 | null {
    return this.decoyRemaining > 0 ? this.decoyPosition : null;
  }

  activateVipTrial(gadgetId: GadgetId = 'cloak', durationSeconds = 180): void {
    const remaining = this.store.tempBoost.vipTrialGadget === gadgetId ? this.store.tempBoost.vipTrialRemaining : 0;
    this.store.tempBoost.vipTrialRemaining = remaining + Math.max(0,durationSeconds);
    this.store.tempBoost.vipTrialGadget = gadgetId;
    this.store.gadgetCooldownRemaining = 0;
    this.store.notify();
  }

  tryUseEquippedGadget(player: PlayerController): boolean {
    const gadgetId = this.store.getActiveGadget();
    if (!gadgetId || player.isRespawning()) return false;
    if (this.store.gadgetCooldownRemaining > 0) return false;

    const cfg = GADGET_BY_ID[gadgetId];
    if (!cfg) return false;

    if (gadgetId === 'grapple') {
      const target = this.findNearestGrappleNode(player);
      if (!target) {
        this.bus.emit('FLOATING_TEXT_REQUEST', {
          text: 'NO HOOK IN RANGE',
          color: '#fb923c',
          position: { x: player.position.x, y: player.position.y + 2.2, z: player.position.z },
        });
        return false;
      }
      player.startGrapple(target.position, cfg.duration);
    } else if (gadgetId === 'dash') {
      player.setDashBoost(2.4);
      player.applyDashImpulse(21.0);
    } else if (gadgetId === 'decoy') {
      this.decoyPosition.copy(player.position);
      this.decoyRemaining = cfg.duration;
      this.decoyMesh.position.copy(this.decoyPosition);
      this.decoyMesh.visible = true;
    } else if (gadgetId === 'cloak') {
      player.setCloakActive(true);
    }

    this.store.gadgetCooldownRemaining = cfg.cooldown;
    this.store.gadgetCooldownDuration = cfg.cooldown;
    this.store.gadgetActiveRemaining = cfg.duration;
    this.store.notify();

    this.bus.emit('GADGET_USED', {
      gadgetId,
      position: { x: player.position.x, y: player.position.y, z: player.position.z },
    });
    this.bus.emit('PARTICLE_BURST', {
      color: new THREE.Color(cfg.badgeColor).getHex(),
      count: 10,
      position: { x: player.position.x, y: player.position.y + 0.9, z: player.position.z },
    });
    return true;
  }

  update(dt: number, player: PlayerController, useRequested: boolean): void {
    if (useRequested) {
      this.tryUseEquippedGadget(player);
    }

    if (this.store.gadgetCooldownRemaining > 0) {
      this.store.gadgetCooldownRemaining = Math.max(0, this.store.gadgetCooldownRemaining - dt);
    }

    if (this.store.gadgetActiveRemaining > 0) {
      this.store.gadgetActiveRemaining = Math.max(0, this.store.gadgetActiveRemaining - dt);
      if (this.store.gadgetActiveRemaining <= 0) {
        player.setDashBoost(1.0);
        player.setCloakActive(false);
      }
    }

    if (this.decoyRemaining > 0) {
      this.decoyRemaining = Math.max(0, this.decoyRemaining - dt);
      this.decoyMesh.rotation.y += dt * 3.5;
      if (this.decoyRemaining <= 0) {
        this.decoyMesh.visible = false;
      }
    }
  }

  private findNearestGrappleNode(player: PlayerController): GrappleNode | null {
    const fwdX = -Math.sin(player.getYaw());
    const fwdZ = -Math.cos(player.getYaw());
    let best: GrappleNode | null = null;
    let bestScore = Infinity;

    for (const node of this.grappleNodes) {
      const dx = node.position.x - player.position.x;
      const dy = node.position.y - player.position.y;
      const dz = node.position.z - player.position.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > node.range || dist < 1.5) continue;

      const horizLen = Math.hypot(dx, dz);
      const dot = horizLen > 0.1 ? (dx / horizLen) * fwdX + (dz / horizLen) * fwdZ : 1;
      if (dot < 0.15) continue;

      const score = dist * (1.2 - dot * 0.4);
      if (score < bestScore) {
        bestScore = score;
        best = node;
      }
    }
    return best;
  }
}
