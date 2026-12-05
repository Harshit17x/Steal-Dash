/**
 * Boids flock (separation / alignment / cohesion + orbit target) circling
 * the city. Wings flap by scaling the V-shaped mesh on Y per instance.
 * One draw call, no shadows.
 */
import * as THREE from 'three';

interface Bird {
  p: THREE.Vector3;
  v: THREE.Vector3;
  flap: number;
  flapRate: number;
}

const SEP_R = 2.2;
const ALIGN_R = 7;
const COH_R = 9;
const MIN_SPEED = 5;
const MAX_SPEED = 9.5;

const _acc = new THREE.Vector3();
const _sep = new THREE.Vector3();
const _ali = new THREE.Vector3();
const _coh = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _target = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _fwd = new THREE.Vector3(0, 0, 1);
const _dir = new THREE.Vector3();

export class BirdFlock {
  readonly mesh: THREE.InstancedMesh;
  private birds: Bird[] = [];
  private time = 0;

  constructor(
    private center: THREE.Vector3,
    private orbitRadius: number,
    count = 16
  ) {
    const geo = new THREE.BufferGeometry();
    // Body point at origin; wings swept back. Facing +Z.
    const v = new Float32Array([
      0, 0, 0.35, -0.75, 0.2, -0.15, 0, 0, -0.25,
      0, 0, 0.35, 0, 0, -0.25, 0.75, 0.2, -0.15,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(v, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ color: 0x334155, side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.name = 'advanced_birds';
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      this.birds.push({
        p: new THREE.Vector3(
          center.x + Math.cos(a) * orbitRadius * 0.6 + (Math.random() - 0.5) * 4,
          center.y + (Math.random() - 0.5) * 4,
          center.z + Math.sin(a) * orbitRadius * 0.6 + (Math.random() - 0.5) * 4
        ),
        v: new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(MIN_SPEED + 1),
        flap: Math.random() * 10,
        flapRate: 9 + Math.random() * 4,
      });
    }
  }

  update(dt: number): void {
    if (dt <= 0) return;
    this.time += dt;
    // The orbit target slowly circles the centre; the flock chases it.
    const ta = this.time * 0.12;
    _target.set(
      this.center.x + Math.cos(ta) * this.orbitRadius,
      this.center.y + Math.sin(this.time * 0.3) * 3,
      this.center.z + Math.sin(ta) * this.orbitRadius
    );

    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i]!;
      _sep.set(0, 0, 0);
      _ali.set(0, 0, 0);
      _coh.set(0, 0, 0);
      let nAli = 0;
      let nCoh = 0;
      for (let j = 0; j < this.birds.length; j++) {
        if (i === j) continue;
        const o = this.birds[j]!;
        const d = b.p.distanceTo(o.p);
        if (d < SEP_R && d > 1e-4) _sep.add(_tmp.subVectors(b.p, o.p).divideScalar(d * d));
        if (d < ALIGN_R) {
          _ali.add(o.v);
          nAli++;
        }
        if (d < COH_R) {
          _coh.add(o.p);
          nCoh++;
        }
      }
      _acc.set(0, 0, 0);
      _acc.addScaledVector(_sep, 6);
      if (nAli) _acc.addScaledVector(_ali.divideScalar(nAli).sub(b.v), 0.9);
      if (nCoh) _acc.addScaledVector(_coh.divideScalar(nCoh).sub(b.p), 0.35);
      _acc.addScaledVector(_tmp.subVectors(_target, b.p), 0.12);

      b.v.addScaledVector(_acc, dt);
      b.v.y *= 0.98;
      const sp = b.v.length();
      if (sp > MAX_SPEED) b.v.multiplyScalar(MAX_SPEED / sp);
      else if (sp < MIN_SPEED) b.v.multiplyScalar(MIN_SPEED / Math.max(sp, 1e-3));
      b.p.addScaledVector(b.v, dt);

      // Flap faster when climbing, glide when descending.
      const climb = b.v.y / MAX_SPEED;
      b.flap += dt * b.flapRate * (climb < -0.15 ? 0.25 : 1 + climb);
      const flapY = climb < -0.15 ? 0.35 : Math.sin(b.flap) * 1.4;

      _dir.copy(b.v).normalize();
      _q.setFromUnitVectors(_fwd, _dir);
      _s.set(1, flapY, 1);
      this.mesh.setMatrixAt(i, _m.compose(b.p, _q, _s));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
