/**
 * C5 — Multi-carry stack.
 *
 * Capacity: 1 relic, +1 with Carry Pad I, +1 with Carry Pad II (max 3).
 * The top relic is still drawn by PlayerController (heldPivot); this draws the
 * relics *under* it as a wobbly tower above the player's head. Each layer has
 * its own SpringSway with more lag and gain the higher it sits, and layers lean
 * opposite to acceleration so the tower visibly trails the run. ≤ 2 meshes, only
 * visible while stacking.
 */
import * as THREE from 'three';
import type { HeldLoot } from '../../core/EventBus';
import { SpringSway } from '../anim/SpringSway';

export const MAX_CARRY = 3;
export const CARRY_CAPACITY_PADS = ['pad_carry1', 'pad_carry2'] as const;

export function getCarryCapacity(unlockedPads: readonly string[]): number {
  let n = 1;
  for (const id of CARRY_CAPACITY_PADS) if (unlockedPads.includes(id)) n++;
  return Math.min(MAX_CARRY, n);
}

/** Height of the top (PlayerController-drawn) relic above the player's feet. */
const TOP_Y = 2.38;
const LAYER_GAP = 0.55;

export class CarryStackVisual {
  readonly group = new THREE.Group();
  private layers: { mesh: THREE.Mesh; sway: SpringSway; key: string }[] = [];

  constructor(
    private getGeometry: (meshName: string) => THREE.BufferGeometry | undefined,
    material: THREE.Material,
  ) {
    this.group.name = 'carry_stack';
    for (let i = 0; i < MAX_CARRY - 1; i++) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
      mesh.visible = false;
      mesh.castShadow = false;
      mesh.name = `carry_stack_${i}`;
      // Higher layers: softer spring, more gain → more lag / wobble.
      const sway = new SpringSway({ gain: 0.03 + 0.018 * (i + 1), stiffness: 95 - 22 * i, damping: 7.5 - 1.2 * i });
      this.layers.push({ mesh, sway, key: '' });
      this.group.add(mesh);
    }
  }

  /**
   * `stack` = relics under the held one (bottom → top). Layer 0 sits right above
   * the held relic.
   */
  update(dt: number, stack: readonly HeldLoot[], pos: THREE.Vector3, vel: THREE.Vector3, yaw: number, hidden: boolean): void {
    // Draw the *top-most* stacked relics closest to the held relic.
    const n = hidden ? 0 : Math.min(stack.length, this.layers.length);
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    let accRoll = 0;
    let accPitch = 0;
    for (let i = 0; i < this.layers.length; i++) {
      const L = this.layers[i]!;
      const loot = i < n ? stack[stack.length - 1 - i] : undefined;
      if (!loot) {
        if (L.mesh.visible) {
          L.mesh.visible = false;
          L.sway.reset();
        }
        continue;
      }
      if (L.key !== loot.meshName) {
        L.key = loot.meshName;
        L.mesh.geometry = this.getGeometry(loot.meshName) ?? L.mesh.geometry;
      }
      L.sway.update(dt, vel.x, vel.y, vel.z, yaw);
      accPitch += L.sway.pitch;
      accRoll += L.sway.roll;
      // Lateral offset grows with height (accumulated tilt of the layers below).
      const h = TOP_Y + LAYER_GAP * (i + 1);
      const localX = -Math.sin(accRoll) * LAYER_GAP * (i + 1) * 0.9;
      const localZ = Math.sin(accPitch) * LAYER_GAP * (i + 1) * 0.9 - 0.1;
      L.mesh.visible = true;
      L.mesh.position.set(pos.x + localX * cosY + localZ * sinY, pos.y + h, pos.z - localX * sinY + localZ * cosY);
      L.mesh.rotation.set(accPitch, yaw + i * 0.5, accRoll, 'YXZ');
      L.mesh.scale.setScalar(0.85);
    }
  }

  dispose(): void {
    this.group.clear();
  }
}
