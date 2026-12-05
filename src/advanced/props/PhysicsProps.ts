/**
 * Interactive physics props: kickable beach balls, sliding/tumbling crates
 * and wobbling traffic cones. Simulated by RigidWorld, rendered with one
 * InstancedMesh per prop type (3 draw calls total).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RigidBody, RigidWorld } from '../physics/RigidWorld';
import type { FloorSpot } from './placement';

interface PropInstance {
  body: RigidBody;
  home: FloorSpot;
  quat: THREE.Quaternion;
  /** Cone wobble spring state (tilt angle + angular velocity). */
  tilt: number;
  tiltVel: number;
  tiltAxis: THREE.Vector3;
  respawnTimer: number;
  tumbleAxis: THREE.Vector3;
  tumbleRate: number;
}

const BALL_R = 0.42;
const CRATE_S = 0.8;
const CONE_H = 0.78;
const CONE_R = 0.24; // simulated sphere radius for the cone base

const BALL_COLORS = [0xff4d6d, 0xffc531, 0x3ddc84, 0x2fa4ff, 0xb05bff, 0xff8a3d];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0);
const LOCAL_AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)] as const;

function paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = g.attributes.position!.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

function buildBallGeometry(): THREE.BufferGeometry {
  // Two-tone beach ball: white polar caps around a tinted body (tint via instance color).
  const body = paint(new THREE.SphereGeometry(BALL_R, 12, 8), 0xffffff);
  const capTop = paint(new THREE.CylinderGeometry(BALL_R * 0.36, BALL_R * 0.36, 0.02, 8).translate(0, BALL_R - 0.004, 0), 0xffffff);
  const capBot = paint(new THREE.CylinderGeometry(BALL_R * 0.36, BALL_R * 0.36, 0.02, 8).translate(0, -BALL_R + 0.004, 0), 0xffffff);
  const stripe = paint(new THREE.TorusGeometry(BALL_R * 1.002, 0.035, 3, 16), 0xffffff);
  const merged = mergeGeometries([body, capTop, capBot, stripe], false)!;
  // Stripe is darkened per-vertex so the instance tint shows two tones.
  const colors = merged.attributes.color as THREE.BufferAttribute;
  const bodyCount = body.attributes.position!.count;
  const capCount = capTop.attributes.position!.count + capBot.attributes.position!.count;
  for (let i = bodyCount + capCount; i < colors.count; i++) colors.setXYZ(i, 0.95, 0.95, 0.95);
  // Lighten the body near the poles for a classic beach-ball look.
  const pos = merged.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bodyCount; i++) {
    const y = Math.abs(pos.getY(i)) / BALL_R;
    const w = y > 0.82 ? 1 : 0.0;
    colors.setXYZ(i, 1, 1, 1);
    if (w === 0 && Math.floor((Math.atan2(pos.getZ(i), pos.getX(i)) + Math.PI) / (Math.PI / 3)) % 2 === 0) {
      colors.setXYZ(i, 0.62, 0.62, 0.62);
    }
  }
  return merged;
}

function buildCrateGeometry(): THREE.BufferGeometry {
  const s = CRATE_S;
  const parts: THREE.BufferGeometry[] = [paint(new THREE.BoxGeometry(s * 0.96, s * 0.96, s * 0.96), 0xd99a4e)];
  const plank = 0xa8652c;
  const t = 0.07;
  // Vertical corner posts + top/bottom rims give the crate silhouette.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push(paint(new THREE.BoxGeometry(t, s, t).translate(sx * (s / 2 - t / 2), 0, sz * (s / 2 - t / 2)), plank));
    }
  }
  for (const sy of [-1, 1]) {
    parts.push(paint(new THREE.BoxGeometry(s, t, s).translate(0, sy * (s / 2 - t / 2), 0), plank));
  }
  // Diagonal brace on two faces.
  const brace = new THREE.BoxGeometry(s * 1.18, t * 0.9, 0.03);
  for (const sz of [-1, 1]) {
    parts.push(paint(brace.clone().rotateZ(Math.PI / 4).translate(0, 0, sz * (s / 2 + 0.005)), plank));
  }
  return mergeGeometries(parts, false)!;
}

function buildConeGeometry(): THREE.BufferGeometry {
  const base = paint(new THREE.BoxGeometry(0.56, 0.06, 0.56).translate(0, 0.03, 0), 0x2b2f3a);
  const cone = paint(new THREE.CylinderGeometry(0.04, 0.24, CONE_H - 0.06, 10, 1, true).translate(0, 0.06 + (CONE_H - 0.06) / 2, 0), 0xff7a1a);
  const band = paint(new THREE.CylinderGeometry(0.135, 0.165, 0.13, 10, 1, true).translate(0, 0.42, 0), 0xffffff);
  const g = mergeGeometries([base, cone, band], false)!;
  // Origin at the simulated sphere centre (CONE_R above the floor).
  g.translate(0, -CONE_R, 0);
  return g;
}

export class PhysicsProps {
  readonly group = new THREE.Group();
  private balls: PropInstance[] = [];
  private crates: PropInstance[] = [];
  private cones: PropInstance[] = [];
  private ballMesh: THREE.InstancedMesh;
  private crateMesh: THREE.InstancedMesh;
  private coneMesh: THREE.InstancedMesh;

  constructor(
    private world: RigidWorld,
    spots: FloorSpot[],
    counts: { balls: number; crates: number; cones: number },
    castShadows: boolean
  ) {
    this.group.name = 'advanced_physics_props';
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });

    let i = 0;
    const take = (n: number) => spots.slice(i, (i += n));
    const ballSpots = take(counts.balls);
    const crateSpots = take(counts.crates);
    const coneSpots = take(counts.cones);

    this.ballMesh = new THREE.InstancedMesh(buildBallGeometry(), mat, Math.max(1, ballSpots.length));
    this.crateMesh = new THREE.InstancedMesh(buildCrateGeometry(), mat, Math.max(1, crateSpots.length));
    this.coneMesh = new THREE.InstancedMesh(buildConeGeometry(), mat, Math.max(1, coneSpots.length));
    for (const [mesh, name] of [
      [this.ballMesh, 'advanced_balls'],
      [this.crateMesh, 'advanced_crates'],
      [this.coneMesh, 'advanced_cones'],
    ] as const) {
      mesh.name = name;
      // Cones are thin: skip their shadow pass to save a draw call.
      mesh.castShadow = castShadows && mesh !== this.coneMesh;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // instances move; bounds are not recomputed
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
    }
    this.ballMesh.count = ballSpots.length;
    this.crateMesh.count = crateSpots.length;
    this.coneMesh.count = coneSpots.length;

    ballSpots.forEach((s, idx) => {
      this.balls.push(this.spawn(s, 'ball', BALL_R, 0.6, 0.78, 0.35));
      this.ballMesh.setColorAt(idx, new THREE.Color(BALL_COLORS[idx % BALL_COLORS.length]!));
    });
    crateSpots.forEach((s, idx) => {
      const p = this.spawn(s, 'box', CRATE_S / 2, 3.0, 0.15, 0.7);
      p.quat.setFromAxisAngle(_up, (idx * 1.37) % (Math.PI / 2));
      this.crates.push(p);
    });
    coneSpots.forEach((s, idx) => {
      const p = this.spawn(s, 'cone', CONE_R, 0.8, 0.2, 0.8);
      p.quat.setFromAxisAngle(_up, idx * 0.7);
      this.cones.push(p);
    });
    if (this.ballMesh.instanceColor) this.ballMesh.instanceColor.needsUpdate = true;
    this.update(0);
  }

  private spawn(home: FloorSpot, kind: 'ball' | 'box' | 'cone', radius: number, mass: number, restitution: number, friction: number): PropInstance {
    const body = this.world.add(home.x, home.y + radius + 0.01, home.z, {
      kind,
      radius,
      mass,
      restitution,
      friction,
      drag: kind === 'ball' ? 0.25 : 0.1,
      sleeping: true,
    });
    return {
      body,
      home,
      quat: new THREE.Quaternion(),
      tilt: 0,
      tiltVel: 0,
      tiltAxis: new THREE.Vector3(1, 0, 0),
      respawnTimer: 0,
      tumbleAxis: new THREE.Vector3(1, 0, 0),
      tumbleRate: 0,
    };
  }

  allBodies(): RigidBody[] {
    return [...this.balls, ...this.crates, ...this.cones].map((p) => p.body);
  }

  update(dt: number): void {
    this.syncList(this.balls, this.ballMesh, dt, 'ball');
    this.syncList(this.crates, this.crateMesh, dt, 'box');
    this.syncList(this.cones, this.coneMesh, dt, 'cone');
  }

  private syncList(list: PropInstance[], mesh: THREE.InstancedMesh, dt: number, kind: 'ball' | 'box' | 'cone'): void {
    let dirty = false;
    for (let idx = 0; idx < list.length; idx++) {
      const p = list[idx]!;
      const b = p.body;

      if (!b.alive) {
        // Fell off the map: respawn at home after a short delay.
        p.respawnTimer += dt;
        if (p.respawnTimer > 4) {
          p.respawnTimer = 0;
          const nb = this.world.add(p.home.x, p.home.y + b.radius + 1.5, p.home.z, {
            kind: b.kind,
            radius: b.radius,
            mass: 1 / (b.invMass || 1),
            restitution: b.restitution,
            friction: b.friction,
            drag: b.drag,
          });
          p.body = nb;
          p.quat.identity();
        }
        _m.makeScale(0, 0, 0);
        mesh.setMatrixAt(idx, _m);
        dirty = true;
        continue;
      }
      if (b.sleeping && dt > 0 && p.tilt === 0 && p.tiltVel === 0) continue;

      if (kind === 'ball') {
        integrateQuat(p.quat, b.wx, b.wy, b.wz, dt);
      } else if (kind === 'box') {
        const hSpeed = Math.hypot(b.vx, b.vz);
        if (!b.grounded && (hSpeed > 2.5 || Math.abs(b.vy) > 3)) {
          // Airborne tumble around the axis perpendicular to travel.
          if (p.tumbleRate === 0) {
            p.tumbleAxis.set(b.vz, 0, -b.vx).normalize();
            if (p.tumbleAxis.lengthSq() < 0.5) p.tumbleAxis.set(1, 0, 0);
            p.tumbleRate = Math.min(9, hSpeed * 1.4 + 2);
          }
          _q.setFromAxisAngle(p.tumbleAxis, p.tumbleRate * dt);
          p.quat.premultiply(_q);
        } else {
          p.tumbleRate = 0;
          // Settle flat onto the nearest face, keeping heading (a box can't roll).
          settleFlat(p.quat, dt);
          if (hSpeed > 0.3) {
            _q.setFromAxisAngle(_up, Math.sign(b.vx * 0.7 + b.vz) * hSpeed * 0.18 * dt);
            p.quat.premultiply(_q);
          }
        }
      } else {
        // Cone: damped spring wobble driven by impacts.
        if (b.impact > 0.5) {
          const hs = Math.hypot(b.vx, b.vz);
          if (hs > 0.05) p.tiltAxis.set(b.vz / hs, 0, -b.vx / hs);
          p.tiltVel += Math.min(6, b.impact) * 1.6;
        }
        const k = 70;
        const c = 5.5;
        p.tiltVel += (-k * p.tilt - c * p.tiltVel) * dt;
        p.tilt += p.tiltVel * dt;
        p.tilt = Math.max(-0.9, Math.min(0.9, p.tilt));
        if (Math.abs(p.tilt) < 0.002 && Math.abs(p.tiltVel) < 0.02) {
          p.tilt = 0;
          p.tiltVel = 0;
        }
        const hs = Math.hypot(b.vx, b.vz);
        if (hs > 0.4) {
          _q.setFromAxisAngle(_up, hs * 0.5 * dt);
          p.quat.premultiply(_q);
        }
      }
      b.impact = 0;

      _v.set(b.x, b.y, b.z);
      if (kind === 'cone' && p.tilt !== 0) {
        // Pivot the wobble around the base contact, not the centre.
        _q2.setFromAxisAngle(p.tiltAxis, p.tilt);
        _q.copy(_q2).multiply(p.quat);
        _axis.set(0, CONE_R, 0).applyQuaternion(_q2);
        _v.x += -_axis.x;
        _v.z += -_axis.z;
        _v.y += -CONE_R + _axis.y;
        _m.compose(_v, _q, _scale);
      } else {
        _m.compose(_v, p.quat, _scale);
      }
      mesh.setMatrixAt(idx, _m);
      dirty = true;
    }
    if (dirty) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.ballMesh, this.crateMesh, this.coneMesh]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    (this.ballMesh.material as THREE.Material).dispose();
  }
}

function integrateQuat(q: THREE.Quaternion, wx: number, wy: number, wz: number, dt: number): void {
  const w = Math.hypot(wx, wy, wz);
  if (w < 1e-5 || dt <= 0) return;
  _axis.set(wx / w, wy / w, wz / w);
  _q.setFromAxisAngle(_axis, w * dt);
  q.premultiply(_q).normalize();
}

/** Slerp toward the closest orientation where a face points up, preserving yaw. */
function settleFlat(q: THREE.Quaternion, dt: number): void {
  if (dt <= 0) return;
  // Find which local axis is most aligned with world up.
  const axes = LOCAL_AXES;
  let best = axes[1]!;
  let bestDot = 0;
  let sign = 1;
  for (const a of axes) {
    const d = _v.copy(a).applyQuaternion(q).y;
    if (Math.abs(d) > bestDot) {
      bestDot = Math.abs(d);
      best = a;
      sign = Math.sign(d) || 1;
    }
  }
  if (bestDot > 0.9995) return;
  _v.copy(best).multiplyScalar(sign).applyQuaternion(q); // current world dir of that axis
  _q.setFromUnitVectors(_v, _up); // rotation that makes it point up
  _q2.copy(_q).multiply(q);
  q.slerp(_q2, 1 - Math.exp(-14 * dt));
}
