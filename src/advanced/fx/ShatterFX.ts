/**
 * Glass-case shatter + gold sparks when a relic is grabbed. Shards are real
 * RigidWorld debris bodies (bounce on floors/walls), rendered as one
 * InstancedMesh with per-instance colour.
 */
import * as THREE from 'three';
import type { RigidBody, RigidWorld } from '../physics/RigidWorld';

interface Shard {
  body: RigidBody | null;
  spin: THREE.Vector3;
  quat: THREE.Quaternion;
  life: number;
  scale: number;
}

const GLASS = new THREE.Color(0xc9f1ff);
const GOLD = new THREE.Color(0xffc531);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _axis = new THREE.Vector3();

export class ShatterFX {
  readonly mesh: THREE.InstancedMesh;
  private shards: Shard[] = [];
  private cursor = 0;

  constructor(private world: RigidWorld, capacity = 72) {
    // Thin triangular shard; flat-shaded so it glints as it spins.
    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      0, 0.16, 0, -0.08, -0.08, 0.012, 0.09, -0.06, -0.012,
      0, 0.16, 0, 0.09, -0.06, -0.012, -0.08, -0.08, 0.012,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      roughness: 0.15,
      metalness: 0.3,
      emissive: 0x335566,
      emissiveIntensity: 0.6,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.name = 'advanced_shatter';
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.visible = false;
    for (let i = 0; i < capacity; i++) {
      this.shards.push({ body: null, spin: new THREE.Vector3(), quat: new THREE.Quaternion(), life: 0, scale: 1 });
      this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
      this.mesh.setColorAt(i, GLASS);
    }
  }

  burst(x: number, y: number, z: number, glassCount = 16, goldCount = 10, rarityBoost = 1): void {
    this.mesh.visible = true;
    const total = glassCount + goldCount;
    for (let n = 0; n < total; n++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % this.shards.length;
      const s = this.shards[idx]!;
      if (s.body?.alive) this.world.remove(s.body);
      const gold = n >= glassCount;
      const ang = Math.random() * Math.PI * 2;
      const sp = (gold ? 2.5 : 3.5) + Math.random() * 3 * rarityBoost;
      const life = 1.4 + Math.random() * 1.0;
      const body = this.world.add(x + Math.cos(ang) * 0.25, y + 0.4 + Math.random() * 0.4, z + Math.sin(ang) * 0.25, {
        kind: 'debris',
        radius: 0.05,
        mass: 0.05,
        restitution: gold ? 0.55 : 0.3,
        friction: 0.9,
        drag: 0.6,
        ttl: life,
      });
      body.vx = Math.cos(ang) * sp;
      body.vz = Math.sin(ang) * sp;
      body.vy = 4 + Math.random() * 4;
      s.body = body;
      s.life = life;
      s.scale = gold ? 0.55 : 0.8 + Math.random() * 0.7;
      s.spin.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(24);
      s.quat.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      this.mesh.setColorAt(idx, gold ? GOLD : GLASS);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    let dirty = false;
    let active = 0;
    for (let i = 0; i < this.shards.length; i++) {
      const s = this.shards[i]!;
      const b = s.body;
      if (!b) continue;
      if (!b.alive) {
        s.body = null;
        this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
        dirty = true;
        continue;
      }
      active++;
      const spinScale = b.grounded ? 0.15 : 1;
      const w = s.spin.length() * spinScale;
      if (w > 1e-4) {
        _axis.copy(s.spin).normalize();
        _q.setFromAxisAngle(_axis, w * dt);
        s.quat.premultiply(_q);
      }
      // Shrink out over the last 0.35 s of life.
      const k = Math.min(1, b.ttl / 0.35) * s.scale;
      _v.set(b.x, b.y, b.z);
      _s.set(k, k, k);
      this.mesh.setMatrixAt(i, _m.compose(_v, s.quat, _s));
      dirty = true;
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = active > 0;
  }
}
