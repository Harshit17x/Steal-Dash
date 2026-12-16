/**
 * V4 D1: the persistent Vault-House tower at layoutV4.HOUSE_TOWER.
 *
 * Every owned room shows its current tier mesh (AG-3 house_tiers.glb, K3
 * names). All built rooms are merged into ONE mesh (1 draw call) and the next
 * floor you can build appears as a translucent ghost (1 draw call) so the goal
 * is visible in the world. A box collider grows with the tower.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AABB } from '../core/Physics';
import { HOUSE_TOWER } from '../data/layoutV4';
import {
  floorComplete,
  isFloorUnlocked,
  meshName,
  NAMED_FLOORS,
  ROOMS_PER_FLOOR,
  tierOf,
  topFloor,
  type HouseTiers,
} from '../data/baseTierConfig';

/** Wing floors (6+) reuse the 3 AG-3 wing variants (f6..f8), stacking up every 3 wings. */
export function houseMeshFor(floor: number, room: number, tier: number): { name: string; lift: number } {
  if (floor <= NAMED_FLOORS + 3) return { name: meshName(floor, room, tier), lift: 0 };
  const w = floor - NAMED_FLOORS - 1; // 0-based wing index
  const variant = NAMED_FLOORS + 1 + (w % 3);
  return { name: meshName(variant, room, tier), lift: Math.floor(w / 3) * HOUSE_TOWER.floorHeight };
}

export class HouseTower {
  readonly group = new THREE.Group();
  /** Tower collider (footprint × built height); disabled until a room exists. */
  readonly collider: AABB;
  /** Terminal kiosk collider at `HOUSE_TOWER.terminal` (opens the House shop). */
  readonly terminalCollider: AABB;
  private geoms: Map<string, THREE.BufferGeometry> | null = null;
  private built: THREE.Mesh;
  private ghost: THREE.Mesh;
  private terminalMesh: THREE.Mesh;
  private lastKey = '';
  private ghostMat: THREE.MeshStandardMaterial;
  private t = 0;

  constructor(private readonly material: THREE.Material) {
    this.group.name = 'v4_house_tower';
    this.group.position.set(HOUSE_TOWER.x, 0, HOUSE_TOWER.z);
    this.built = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.built.castShadow = true;
    this.built.receiveShadow = true;
    this.ghostMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.22, depthWrite: false, emissive: 0x38bdf8, emissiveIntensity: 0.35 });
    this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), this.ghostMat);
    this.ghost.renderOrder = 2;
    this.built.visible = this.ghost.visible = false;

    const termGeo = new THREE.BoxGeometry(1.1, 1.2, 0.8);
    this.terminalMesh = new THREE.Mesh(termGeo, this.ghostMat);
    this.terminalMesh.name = 'v4_house_terminal';
    this.terminalMesh.position.set(HOUSE_TOWER.terminal.x - HOUSE_TOWER.x, 0.6, HOUSE_TOWER.terminal.z - HOUSE_TOWER.z);

    this.group.add(this.built, this.ghost, this.terminalMesh);
    const hw = HOUSE_TOWER.width / 2;
    const hd = HOUSE_TOWER.depth / 2;
    this.collider = {
      minX: HOUSE_TOWER.x - hw,
      maxX: HOUSE_TOWER.x + hw,
      minY: 0,
      maxY: 0,
      minZ: HOUSE_TOWER.z - hd,
      maxZ: HOUSE_TOWER.z + hd,
      enabled: false,
    };
    this.terminalCollider = {
      minX: HOUSE_TOWER.terminal.x - 0.55,
      maxX: HOUSE_TOWER.terminal.x + 0.55,
      minY: 0,
      maxY: 1.2,
      minZ: HOUSE_TOWER.terminal.z - 0.4,
      maxZ: HOUSE_TOWER.terminal.z + 0.4,
      enabled: true,
    };
  }

  setGeometries(g: Map<string, THREE.BufferGeometry>): void {
    this.geoms = g;
    this.lastKey = '';
  }

  isLoaded(): boolean {
    return this.geoms !== null;
  }

  /** Rebuild when the house changes (cheap no-op otherwise). */
  sync(house: HouseTiers, rebirths: number): void {
    const key = `${rebirths}|${Object.entries(house).filter(([, v]) => v > 0).sort().map(([k, v]) => `${k}${v}`).join(',')}`;
    if (key === this.lastKey || !this.geoms) return;
    this.lastKey = key;
    const top = topFloor(house);
    const parts: THREE.BufferGeometry[] = [];
    for (let f = 1; f <= top; f++) {
      for (let r = 0; r < ROOMS_PER_FLOOR; r++) {
        const tier = tierOf(house, f, r);
        if (tier > 0) this.push(parts, f, r, tier);
      }
    }
    this.replace(this.built, parts);
    // Ghost: unbuilt rooms of the lowest open floor that isn't complete (or the next floor).
    const ghostParts: THREE.BufferGeometry[] = [];
    for (let f = 1; f <= top + 1; f++) {
      if (!isFloorUnlocked(house, f, rebirths)) break;
      if (floorComplete(house, f, 1)) continue;
      for (let r = 0; r < ROOMS_PER_FLOOR; r++) if (tierOf(house, f, r) === 0) this.push(ghostParts, f, r, 1);
      break;
    }
    this.replace(this.ghost, ghostParts);
    // Collider covers the named tower floors only (wings are open-air annexes).
    let towerTop = 0;
    for (let f = 1; f <= Math.min(top, NAMED_FLOORS); f++) if ([0, 1, 2, 3].some((r) => tierOf(house, f, r) > 0)) towerTop = f;
    this.collider.maxY = towerTop * HOUSE_TOWER.floorHeight;
    this.collider.enabled = towerTop > 0;
    if (!this.collider.enabled) this.ghost.visible = false;
  }

  update(dt: number): void {
    if (!this.ghost.visible) return;
    this.t += dt;
    this.ghostMat.opacity = 0.16 + 0.1 * (0.5 + 0.5 * Math.sin(this.t * 2.4));
  }

  private push(out: THREE.BufferGeometry[], floor: number, room: number, tier: number): void {
    const m = houseMeshFor(floor, room, tier);
    const g = this.geoms?.get(m.name);
    if (!g) return;
    if (m.lift === 0) out.push(g);
    else out.push(g.clone().translate(0, m.lift, 0));
  }

  private replace(mesh: THREE.Mesh, parts: THREE.BufferGeometry[]): void {
    mesh.geometry.dispose();
    mesh.geometry = parts.length > 0 ? (mergeGeometries(parts, false) ?? new THREE.BufferGeometry()) : new THREE.BufferGeometry();
    mesh.visible = parts.length > 0;
  }

  dispose(): void {
    this.built.geometry.dispose();
    this.ghost.geometry.dispose();
    this.terminalMesh.geometry.dispose();
    this.ghostMat.dispose();
  }
}
