/**
 * Physical relic drop: when a hazard knocks a relic out of the player's hands
 * the actual relic is tossed, tumbles, bounces and settles on the real floor.
 * The game's DroppedRelic `position` is written every frame, so the pickup
 * radius and the rarity ring follow the relic wherever it lands.
 */
import * as THREE from 'three';
import type { RigidBody, RigidWorld } from '../physics/RigidWorld';

const RADIUS = 0.3;
const MAX_TOSSES = 8;
/** LootSpawner stores drop y as "feet + 0.15". */
const FEET_OFFSET = 0.15;

interface Toss {
  active: boolean;
  body: RigidBody | null;
  target: THREE.Vector3 | null;
  start: THREE.Vector3;
  isAlive: () => boolean;
  group: THREE.Group;
  mesh: THREE.Mesh;
  halfHeight: number;
  spin: THREE.Vector3;
  settle: number;
}

const _q = new THREE.Quaternion();
const _qUp = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _box = new THREE.Box3();

export class RelicToss {
  readonly group = new THREE.Group();
  private tosses: Toss[] = [];

  constructor(private world: RigidWorld) {
    this.group.name = 'advanced_relic_toss';
  }

  get activeCount(): number {
    return this.tosses.filter((t) => t.active).length;
  }

  /**
   * @param target  the DroppedRelic.position to drive
   * @param isAlive returns false once the drop is picked up or expired
   * @param dirX/dirZ horizontal direction to throw (normalised)
   */
  toss(
    target: THREE.Vector3,
    isAlive: () => boolean,
    geometry: THREE.BufferGeometry | undefined,
    material: THREE.Material,
    dirX: number,
    dirZ: number,
    ttl: number,
    from: { x: number; y: number; z: number }
  ): void {
    const t = this.acquire(material);
    if (geometry && t.mesh.geometry !== geometry) t.mesh.geometry = geometry;
    if (!t.mesh.geometry.boundingBox) t.mesh.geometry.computeBoundingBox();
    _box.copy(t.mesh.geometry.boundingBox!);
    const c = _box.getCenter(_axis);
    // Child mesh centred on the group so it tumbles around its middle.
    t.mesh.position.set(-c.x, -c.y, -c.z);
    t.halfHeight = Math.max(0.15, (_box.max.y - _box.min.y) / 2);

    const body = this.world.add(from.x, from.y + 1.1, from.z, {
      kind: 'debris',
      radius: RADIUS,
      mass: 0.6,
      restitution: 0.3,
      friction: 0.55,
      drag: 0.15,
      ttl: ttl + 1,
    });
    const sp = 1.6 + Math.random() * 0.8;
    const sideways = (Math.random() - 0.5) * 0.8;
    body.vx = dirX * sp - dirZ * sideways;
    body.vz = dirZ * sp + dirX * sideways;
    body.vy = 5.5;

    t.active = true;
    t.body = body;
    t.target = target;
    t.start.copy(target);
    t.isAlive = isAlive;
    t.settle = 0;
    t.spin.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(11);
    t.group.quaternion.identity();
    t.group.position.set(body.x, body.y, body.z);
    t.group.visible = true;
  }

  update(dt: number): void {
    for (const t of this.tosses) {
      if (!t.active) continue;
      const b = t.body;
      if (!t.isAlive() || !b) {
        this.release(t);
        continue;
      }
      if (!b.alive) {
        // Fell out of the world: put the pickup back where it was dropped.
        t.target!.copy(t.start);
        this.release(t);
        continue;
      }

      const floorY = b.y - RADIUS;
      t.target!.set(b.x, floorY + FEET_OFFSET, b.z);

      const resting = b.grounded && Math.hypot(b.vx, b.vz) < 0.6;
      t.settle = resting ? Math.min(1, t.settle + dt * 4) : Math.max(0, t.settle - dt * 2);
      if (t.settle < 1) {
        const w = t.spin.length() * (1 - t.settle) * (b.grounded ? 0.4 : 1);
        if (w > 1e-4) {
          _axis.copy(t.spin).normalize();
          _q.setFromAxisAngle(_axis, w * dt);
          t.group.quaternion.premultiply(_q);
        }
      }
      if (t.settle > 0) {
        // Stand upright and idle-spin like a pickup.
        _qUp.setFromAxisAngle(_axis.set(0, 1, 0), performance.now() * 0.0022);
        t.group.quaternion.slerp(_qUp, Math.min(1, t.settle * dt * 10));
      }
      const restY = floorY + t.halfHeight + 0.05;
      t.group.position.set(b.x, THREE.MathUtils.lerp(b.y, restY, t.settle), b.z);
    }
  }

  dispose(): void {
    for (const t of this.tosses) this.release(t);
  }

  private acquire(material: THREE.Material): Toss {
    let t = this.tosses.find((x) => !x.active);
    if (!t) {
      if (this.tosses.length >= MAX_TOSSES) {
        t = this.tosses[0]!;
        this.release(t);
      } else {
        const group = new THREE.Group();
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.4), material);
        mesh.castShadow = true;
        group.add(mesh);
        this.group.add(group);
        t = {
          active: false, body: null, target: null, start: new THREE.Vector3(), isAlive: () => false,
          group, mesh, halfHeight: 0.25, spin: new THREE.Vector3(), settle: 0,
        };
        this.tosses.push(t);
      }
    }
    t.mesh.material = material;
    return t;
  }

  private release(t: Toss): void {
    if (t.body?.alive) this.world.remove(t.body);
    t.body = null;
    t.target = null;
    t.active = false;
    t.group.visible = false;
  }
}
