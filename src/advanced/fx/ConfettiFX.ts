/**
 * Fluttering confetti: heavy air drag + sideways sway + tumbling quads that
 * settle on the floor and fade. Pure particles (no collisions needed).
 */
import * as THREE from 'three';

interface Piece {
  alive: boolean;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  floorY: number;
  life: number;
  phase: number;
  spinAxis: THREE.Vector3;
  spin: number;
  quat: THREE.Quaternion;
}

const COLORS = [0xff4d6d, 0xffc531, 0x3ddc84, 0x2fa4ff, 0xb05bff, 0xffffff];
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

export class ConfettiFX {
  readonly mesh: THREE.InstancedMesh;
  private pieces: Piece[] = [];
  private cursor = 0;

  constructor(capacity = 220) {
    const geo = new THREE.PlaneGeometry(0.12, 0.2);
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.name = 'advanced_confetti';
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.visible = false;
    for (let i = 0; i < capacity; i++) {
      this.pieces.push({
        alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, floorY: 0, life: 0, phase: 0,
        spinAxis: new THREE.Vector3(1, 0, 0), spin: 0, quat: new THREE.Quaternion(),
      });
      this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
      this.mesh.setColorAt(i, _c.setHex(COLORS[i % COLORS.length]!));
    }
  }

  /** Cone-shaped upward burst from (x, floorY, z). */
  burst(x: number, floorY: number, z: number, count = 60, power = 1): void {
    this.mesh.visible = true;
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.pieces.length;
      const p = this.pieces[i]!;
      const ang = Math.random() * Math.PI * 2;
      const out = (1.5 + Math.random() * 3) * power;
      p.alive = true;
      p.x = x; p.y = floorY + 0.6; p.z = z;
      p.vx = Math.cos(ang) * out;
      p.vz = Math.sin(ang) * out;
      p.vy = (7 + Math.random() * 6) * power;
      p.floorY = floorY + 0.02;
      p.life = 3.2 + Math.random() * 1.2;
      p.phase = Math.random() * 10;
      p.spinAxis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      p.spin = 6 + Math.random() * 10;
      p.quat.identity();
    }
  }

  update(dt: number): void {
    let dirty = false;
    let active = 0;
    const drag = Math.exp(-2.6 * dt);
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i]!;
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
        dirty = true;
        continue;
      }
      active++;
      if (p.y > p.floorY) {
        p.vy -= 9 * dt;
        p.vx *= drag; p.vy *= drag; p.vz *= drag;
        // Flutter: sideways sway that grows as the piece slows.
        p.phase += dt * 7;
        const sway = Math.sin(p.phase) * 1.1;
        p.x += (p.vx + sway * 0.6) * dt;
        p.y += p.vy * dt;
        p.z += (p.vz + Math.cos(p.phase * 0.8) * 0.6) * dt;
        _q.setFromAxisAngle(p.spinAxis, p.spin * dt);
        p.quat.premultiply(_q);
        if (p.y <= p.floorY) {
          p.y = p.floorY;
          // Lie flat on landing.
          p.quat.setFromAxisAngle(_v.set(1, 0, 0), -Math.PI / 2);
          p.life = Math.min(p.life, 1.2);
        }
      }
      const k = Math.min(1, p.life / 0.4);
      _v.set(p.x, p.y, p.z);
      _s.set(k, k, k);
      this.mesh.setMatrixAt(i, _m.compose(_v, p.quat, _s));
      dirty = true;
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
    // Hidden while idle so it costs no draw call.
    this.mesh.visible = active > 0;
  }
}
