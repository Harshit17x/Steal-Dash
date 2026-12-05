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

  spawnCoinArc(x: number, y: number, z: number, count = 10): void {
    const target = Math.max(1, Math.round(count * this.densityScale));
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.homing = true;
      p.pos.set(x, y, z);
      const angle = (spawned / Math.max(1, target)) * Math.PI * 2 + Math.random() * 0.4;
      const spread = 1.8 + Math.random() * 2.2;
      p.vel.set(Math.cos(angle) * spread, 5.2 + Math.random() * 2.6, Math.sin(angle) * spread);
      p.maxLife = 0.65 + Math.random() * 0.18;
      p.life = p.maxLife;
      p.color.setHex(COIN_GOLD_HEX);
      spawned += 1;
      if (spawned >= target) break;
    }
  }

  spawnBurst(x: number, y: number, z: number, colorHex: number, count: number): void {
    const target = Math.max(1, Math.round(count * this.densityScale));
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.homing = false;
      p.pos.set(x, y, z);
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.0 + Math.random() * 4.5;
      p.vel.set(Math.cos(angle) * speed, 3.5 + Math.random() * 4.0, Math.sin(angle) * speed);
      p.maxLife = 0.45 + Math.random() * 0.25;
      p.life = p.maxLife;
      p.color.setHex(colorHex);
      spawned += 1;
      if (spawned >= target) break;
    }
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
        p.vel.y -= 14 * dt;
        p.pos.addScaledVector(p.vel, dt);
      }
      const s = p.homing ? Math.max(0.25, p.life / p.maxLife) * 1.15 : Math.max(0.05, p.life / p.maxLife);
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
