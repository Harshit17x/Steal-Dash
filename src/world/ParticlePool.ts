import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  color: THREE.Color;
  homing: boolean;
  gravityScale: number;
  scaleBias: number;
}

const MAX_PARTICLES = 128;
const COIN_GOLD_HEX = 0xffc531;

export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private particles: Particle[] = [];
  private dummy = new THREE.Object3D();
  private densityScale = 1.0;

  constructor(bus: EventBus) {
    const geo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.6,
        color: new THREE.Color(0xffffff),
        homing: false,
        gravityScale: 1,
        scaleBias: 1,
      });
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.set(0.001, 0.001, 0.001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.particles[i]!.color);
    }

    bus.on('PARTICLE_BURST', ({ color, count, position }) => {
      this.spawnBurst(position.x, position.y, position.z, color, count);
    });
    bus.on('LOOT_PLACED', ({ position }) => {
      this.spawnCoinArc(position.x, position.y + 0.6, position.z, 10);
    });
    bus.on('PAD_PURCHASED', ({ position }) => {
      this.spawnCoinArc(position.x, position.y + 0.5, position.z, 12);
    });
  }

  setDensityScale(scale: number): void {
    this.densityScale = Math.max(0.25, Math.min(1.0, scale));
  }

  getDensityScale(): number {
    return this.densityScale;
  }

  private allocParticles(count: number, init: (p: Particle, idx: number, total: number) => void): number {
    const target = Math.max(1, Math.round(count * this.densityScale));
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.homing = false;
      p.gravityScale = 1;
      p.scaleBias = 1;
      init(p, spawned, target);
      spawned += 1;
      if (spawned >= target) break;
    }
    return spawned;
  }

  spawnCoinArc(x: number, y: number, z: number, count = 10): void {
    this.allocParticles(count, (p, i, total) => {
      p.homing = true;
      p.pos.set(x, y, z);
      const angle = (i / Math.max(1, total)) * Math.PI * 2 + Math.random() * 0.4;
      const spread = 1.8 + Math.random() * 2.2;
      p.vel.set(Math.cos(angle) * spread, 5.2 + Math.random() * 2.6, Math.sin(angle) * spread);
      p.maxLife = 0.65 + Math.random() * 0.18;
      p.life = p.maxLife;
      p.color.setHex(COIN_GOLD_HEX);
    });
  }

  spawnBurst(x: number, y: number, z: number, colorHex: number, count: number): void {
    this.allocParticles(count, (p) => {
      p.pos.set(x, y, z);
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.0 + Math.random() * 4.5;
      p.vel.set(Math.cos(angle) * speed, 3.5 + Math.random() * 4.0, Math.sin(angle) * speed);
      p.maxLife = 0.45 + Math.random() * 0.25;
      p.life = p.maxLife;
      p.color.setHex(colorHex);
    });
  }

  /** Pooled green pulse + sparks (20 instances) on parkour checkpoint. */
  spawnCheckpointPulse(x: number, y: number, z: number, count = 20): number {
    return this.allocParticles(count, (p, i, total) => {
      const a = (i / Math.max(1, total)) * Math.PI * 2;
      const ring = i % 3 !== 0;
      p.pos.set(x + Math.cos(a) * 0.35, y + 0.15, z + Math.sin(a) * 0.35);
      p.vel.set(
        Math.cos(a) * (ring ? 4.4 : 1.6),
        ring ? 1.4 + Math.random() * 0.8 : 4.2 + Math.random() * 2.0,
        Math.sin(a) * (ring ? 4.4 : 1.6)
      );
      p.gravityScale = ring ? 0.25 : 0.65;
      p.scaleBias = ring ? 1.15 : 0.9;
      p.maxLife = ring ? 0.48 : 0.62;
      p.life = p.maxLife;
      p.color.setHex(ring ? 0x22c55e : 0x86efac);
    });
  }

  /** Pooled warm spark + light smoke burst (20 instances) on void/laser respawn. */
  spawnVoidRespawnBurst(x: number, y: number, z: number, count = 20): number {
    return this.allocParticles(count, (p, i, total) => {
      const a = (i / Math.max(1, total)) * Math.PI * 2 + Math.random() * 0.3;
      const smoke = i % 3 === 0;
      p.pos.set(x, y + (smoke ? 0.45 : 0.25), z);
      if (smoke) {
        p.vel.set(Math.cos(a) * (1.2 + Math.random() * 1.4), 2.1 + Math.random() * 1.6, Math.sin(a) * (1.2 + Math.random() * 1.4));
        p.gravityScale = -0.2;
        p.scaleBias = 1.45;
        p.maxLife = 0.72 + Math.random() * 0.18;
        p.color.setHex(0xcbd5e1);
      } else {
        const sp = 2.6 + Math.random() * 3.8;
        p.vel.set(Math.cos(a) * sp, 3.2 + Math.random() * 3.4, Math.sin(a) * sp);
        p.gravityScale = 1.0;
        p.scaleBias = 0.85;
        p.maxLife = 0.44 + Math.random() * 0.18;
        p.color.setHex(i % 2 === 0 ? 0xfb923c : 0xfacc15);
      }
      p.life = p.maxLife;
    });
  }

  /** Pooled lock-picking metallic sparks (18 instances). */
  spawnLockPickSparks(x: number, y: number, z: number, count = 18): number {
    return this.allocParticles(count, (p) => {
      const a = Math.random() * Math.PI * 2;
      const sp = 2.2 + Math.random() * 4.0;
      p.pos.set(x, y, z);
      p.vel.set(Math.cos(a) * sp, 2.4 + Math.random() * 3.2, Math.sin(a) * sp);
      p.gravityScale = 1.15;
      p.scaleBias = 0.75;
      p.maxLife = 0.35 + Math.random() * 0.18;
      p.life = p.maxLife;
      p.color.setHex(Math.random() < 0.7 ? 0xfde047 : 0x38bdf8);
    });
  }

  /** Pooled celebratory floor-unlock fountain (24 instances). */
  spawnFloorFountain(x: number, y: number, z: number, count = 24): number {
    const palette = [0xffd34d, 0x4ade80, 0x38bdf8];
    return this.allocParticles(count, (p, i, total) => {
      const a = (i / Math.max(1, total)) * Math.PI * 2 + Math.random() * 0.25;
      const sp = 1.8 + Math.random() * 3.4;
      p.pos.set(x + Math.cos(a) * 0.5, y + 0.5, z + Math.sin(a) * 0.5);
      p.vel.set(Math.cos(a) * sp, 7.2 + Math.random() * 4.2, Math.sin(a) * sp);
      p.gravityScale = 0.85;
      p.scaleBias = 1.15;
      p.maxLife = 0.85 + Math.random() * 0.3;
      p.life = p.maxLife;
      p.color.setHex(palette[i % palette.length]!);
    });
  }

  /** Pooled light landing dust on course platforms. */
  spawnLandingDust(x: number, y: number, z: number, count = 8): number {
    return this.allocParticles(count, (p, i, total) => {
      const a = (i / Math.max(1, total)) * Math.PI * 2 + Math.random() * 0.4;
      const sp = 1.5 + Math.random() * 1.4;
      p.pos.set(x + Math.cos(a) * 0.25, y + 0.06, z + Math.sin(a) * 0.25);
      p.vel.set(Math.cos(a) * sp, 0.9 + Math.random() * 0.9, Math.sin(a) * sp);
      p.gravityScale = 0.4;
      p.scaleBias = 0.85;
      p.maxLife = 0.32 + Math.random() * 0.14;
      p.life = p.maxLife;
      p.color.setHex(0xe2e8f0);
    });
  }

  update(dt: number, cameraPos?: THREE.Vector3): void {
    let anyChanged = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      anyChanged = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.homing = false;
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.set(0.001, 0.001, 0.001);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      if (p.homing && cameraPos) {
        const progress = 1 - p.life / p.maxLife;
        if (progress < 0.28) {
          p.vel.y -= 10 * dt;
          p.pos.addScaledVector(p.vel, dt);
        } else {
          // Arc coins smoothly toward camera HUD corner
          const pull = Math.min(1, dt * (6 + progress * 10));
          p.pos.x += (cameraPos.x - 1.4 - p.pos.x) * pull;
          p.pos.y += (cameraPos.y + 0.9 - p.pos.y) * pull;
          p.pos.z += (cameraPos.z - p.pos.z) * pull;
        }
      } else {
        p.vel.y -= 14 * p.gravityScale * dt;
        p.pos.addScaledVector(p.vel, dt);
      }
      const s = (p.homing ? Math.max(0.25, p.life / p.maxLife) * 1.15 : Math.max(0.05, p.life / p.maxLife)) * p.scaleBias;
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.set(p.life * 6, p.life * 8, 0);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, p.color);
    }
    if (anyChanged) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }
}
