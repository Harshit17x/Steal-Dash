import * as THREE from 'three';
import type { AudioManager } from '../core/AudioManager';
import type { EventBus } from '../core/EventBus';
import type { GameStore } from '../state/GameStore';
import type { ZoneId } from './LevelLoader';

const MAX_COINS = 300;
const MAX_DIAMONDS = 16;
const COIN_STREAK_WINDOW_S = 1.5;
const FLOAT_BATCH_WINDOW_S = 0.42;

interface CoinSlot {
  active: boolean;
  isBreadcrumb: boolean;
  zone: ZoneId;
  x: number;
  y: number;
  z: number;
  baseY: number;
  vx: number;
  vy: number;
  vz: number;
  respawnTimer: number;
  ttl: number;
  value: number;
}

interface DiamondSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  baseY: number;
  vy: number;
  ttl: number;
}

export function buildLaneBreadcrumbCoords(): Array<{ x: number; y: number; z: number; zone: ZoneId }> {
  const pts: Array<{ x: number; y: number; z: number; zone: ZoneId }> = [];

  // Plaza trail from spawn/base toward Lobby Bridge (East -> West)
  for (let x = -22; x >= -44; x -= 3.5) {
    pts.push({ x, y: 0.55, z: 16, zone: 'hub' });
  }
  // Across Lobby Bridge (-46 to -59)
  for (let x = -47; x >= -58; x -= 2.75) {
    pts.push({ x, y: 0.55, z: 20, zone: 'z1' });
  }
  // Inside Lobby loop (-64 to -98)
  for (let x = -65; x >= -95; x -= 4.2) {
    pts.push({ x, y: 0.55, z: 12, zone: 'z1' });
  }
  for (let x = -65; x >= -95; x -= 4.2) {
    pts.push({ x, y: 0.55, z: 28, zone: 'z1' });
  }
  // Hub -> Laser Hall Bridge (Z: 2 -> -16 along X=-78)
  for (let z = 1; z >= -15; z -= 3.2) {
    pts.push({ x: -78, y: 0.55, z, zone: 'z2' });
  }
  // Inside Laser Hall
  for (let x = -84; x <= -44; x += 5.0) {
    pts.push({ x, y: 0.55, z: -26, zone: 'z2' });
  }
  // Spine -> Deep Vault Bridge (X: -34 to -2 along Z=-21 -> Z=-34)
  for (let x = -34; x <= -4; x += 3.8) {
    pts.push({ x, y: 0.55, z: -21, zone: 'z3' });
  }
  for (let z = -34; z >= -60; z -= 4.2) {
    pts.push({ x: -10, y: 0.55, z, zone: 'z3' });
    pts.push({ x: 10, y: 0.55, z, zone: 'z3' });
  }

  return pts;
}

export class CoinPool {
  readonly group = new THREE.Group();

  private coins: CoinSlot[] = [];
  private diamonds: DiamondSlot[] = [];
  private coinMesh: THREE.InstancedMesh;
  private diamondMesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private elapsed = 0;

  private streak = 0;
  private streakTimer = 0;
  private batchedAmount = 0;
  private batchTimer = 0;
  private lastBatchPos = new THREE.Vector3();

  private onDiamondToast?: () => void;

  constructor(
    private store: GameStore,
    private bus: EventBus,
    private audio?: AudioManager
  ) {
    this.group.name = 'coin_diamond_pool_root';

    // Spinning bevelled gold coin disc
    const coinGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.09, 12);
    coinGeo.rotateZ(Math.PI / 2);
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xffd335,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.35,
    });
    this.coinMesh = new THREE.InstancedMesh(coinGeo, coinMat, MAX_COINS);
    this.coinMesh.castShadow = false;
    this.coinMesh.receiveShadow = false;
    this.group.add(this.coinMesh);

    // Big faceted cyan Diamond gem
    const diamondGeo = new THREE.OctahedronGeometry(0.34, 0);
    const diamondMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.65,
      roughness: 0.18,
      metalness: 0.25,
    });
    this.diamondMesh = new THREE.InstancedMesh(diamondGeo, diamondMat, MAX_DIAMONDS);
    this.diamondMesh.castShadow = false;
    this.group.add(this.diamondMesh);

    for (let i = 0; i < MAX_COINS; i++) {
      this.coins.push({
        active: false,
        isBreadcrumb: false,
        zone: 'hub',
        x: 0,
        y: -100,
        z: 0,
        baseY: 0.55,
        vx: 0,
        vy: 0,
        vz: 0,
        respawnTimer: 0,
        ttl: 0,
        value: 1,
      });
    }
    for (let i = 0; i < MAX_DIAMONDS; i++) {
      this.diamonds.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        baseY: 0.75,
        vy: 0,
        ttl: 0,
      });
    }

    this.bus.on('PLAYER_CAUGHT', () => this.resetStreak());
  }

  setOnDiamondFound(cb: () => void): void {
    this.onDiamondToast = cb;
  }

  initBreadcrumbs(): void {
    const pts = buildLaneBreadcrumbCoords();
    let idx = 0;
    for (const p of pts) {
      if (idx >= MAX_COINS) break;
      const c = this.coins[idx++]!;
      c.active = true;
      c.isBreadcrumb = true;
      c.zone = p.zone;
      c.x = p.x;
      c.y = p.y;
      c.z = p.z;
      c.baseY = p.y;
      c.vx = 0;
      c.vy = 0;
      c.vz = 0;
      c.respawnTimer = 0;
      c.ttl = 0;
      c.value = 1;
    }
    this.syncInstances();
  }

  spawnBurst(
    pos: { x: number; y: number; z: number },
    count: number,
    valueEach = 1,
    diamondChance = 0.01
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.coins.length && spawned < count; i++) {
      const c = this.coins[i]!;
      if (c.isBreadcrumb || c.active) continue;
      const ang = (spawned / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.2 + Math.random() * 2.4;
      c.active = true;
      c.x = pos.x;
      c.y = Math.max(0.55, pos.y + 0.5);
      c.z = pos.z;
      c.baseY = 0.55;
      c.vx = Math.cos(ang) * spd;
      c.vy = 3.5 + Math.random() * 2.2;
      c.vz = Math.sin(ang) * spd;
      c.ttl = 24;
      c.value = valueEach;
      spawned += 1;
    }

    if (diamondChance > 0 && Math.random() < diamondChance) {
      this.spawnDiamond(pos);
    }
  }

  spawnDiamond(pos: { x: number; y: number; z: number }): void {
    const d = this.diamonds.find((slot) => !slot.active);
    if (!d) return;
    d.active = true;
    d.x = pos.x + (Math.random() - 0.5) * 1.4;
    d.y = Math.max(0.8, pos.y + 0.6);
    d.z = pos.z + (Math.random() - 0.5) * 1.4;
    d.baseY = 0.78;
    d.vy = 4.2;
    d.ttl = 45;
  }

  getStreak(): number {
    return this.streak;
  }

  resetStreak(): void {
    this.streak = 0;
    this.streakTimer = 0;
    this.flushBatch();
  }

  getActiveCoinCount(): number {
    let n = 0;
    for (const c of this.coins) if (c.active) n += 1;
    return n;
  }

  update(
    dt: number,
    playerPos: { x: number; y: number; z: number },
    petMagnetBonus = 0,
    activeZones?: Record<ZoneId, boolean>
  ): void {
    this.elapsed += dt;

    if (this.streakTimer > 0) {
      this.streakTimer = Math.max(0, this.streakTimer - dt);
      if (this.streakTimer <= 0) {
        this.streak = 0;
      }
    }

    if (this.batchTimer > 0) {
      this.batchTimer = Math.max(0, this.batchTimer - dt);
      if (this.batchTimer <= 0) {
        this.flushBatch();
      }
    }

    const pickupRadius = 1.2 + Math.max(0, petMagnetBonus);
    const magnetRadius = pickupRadius + 1.8;
    const magnetSq = magnetRadius * magnetRadius;
    const pickupSq = pickupRadius * pickupRadius;

    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i]!;
      if (!c.active) {
        if (c.isBreadcrumb && c.respawnTimer > 0) {
          c.respawnTimer -= dt;
          if (c.respawnTimer <= 0) {
            c.active = true;
          }
        }
        continue;
      }

      if (activeZones && activeZones[c.zone] === false && c.isBreadcrumb) {
        continue;
      }

      if (!c.isBreadcrumb) {
        c.ttl -= dt;
        if (c.ttl <= 0) {
          c.active = false;
          continue;
        }
        if (c.y > c.baseY || c.vy > 0) {
          c.vy -= 16 * dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.z += c.vz * dt;
          c.vx *= 0.94;
          c.vz *= 0.94;
          if (c.y <= c.baseY) {
            c.y = c.baseY;
            c.vy = 0;
            c.vx = 0;
            c.vz = 0;
          }
        }
      }

      const dx = playerPos.x - c.x;
      const dy = playerPos.y + 0.7 - c.y;
      const dz = playerPos.z - c.z;
      const dSq = dx * dx + dz * dz;

      if (dSq <= pickupSq && Math.abs(dy) <= 1.8) {
        this.collectCoin(c);
      } else if (dSq <= magnetSq && Math.abs(dy) <= 2.4) {
        const d = Math.max(0.1, Math.sqrt(dSq));
        const pullSpeed = 11.5 * dt;
        c.x += (dx / d) * pullSpeed;
        c.z += (dz / d) * pullSpeed;
      }
    }

    for (let i = 0; i < this.diamonds.length; i++) {
      const d = this.diamonds[i]!;
      if (!d.active) continue;
      d.ttl -= dt;
      if (d.ttl <= 0) {
        d.active = false;
        continue;
      }
      if (d.y > d.baseY || d.vy > 0) {
        d.vy -= 14 * dt;
        d.y += d.vy * dt;
        if (d.y <= d.baseY) {
          d.y = d.baseY;
          d.vy = 0;
        }
      }
      const dx = playerPos.x - d.x;
      const dz = playerPos.z - d.z;
      if (dx * dx + dz * dz <= pickupSq && Math.abs(playerPos.y + 0.7 - d.y) <= 2.0) {
        d.active = false;
        this.store.addDiamonds(1);
        this.audio?.playDiamondChime();
        this.bus.emit('COIN_COLLECTED', {
          amount: 1,
          totalCoins: this.store.state.coins,
          streak: Math.max(1, this.streak),
          isDiamond: true,
        });
        this.bus.emit('FLOATING_TEXT_REQUEST', {
          text: '+1 DIAMOND!',
          color: '#22d3ee',
          position: { x: d.x, y: d.y + 1.0, z: d.z },
          scale: 1.3,
        });
        this.bus.emit('PARTICLE_BURST', {
          color: 0x22d3ee,
          count: 14,
          position: { x: d.x, y: d.y + 0.4, z: d.z },
        });
        this.onDiamondToast?.();
      }
    }

    this.syncInstances(activeZones);
  }

  private collectCoin(c: CoinSlot): void {
    c.active = false;
    if (c.isBreadcrumb) {
      c.respawnTimer = 45.0;
    }

    this.streakTimer = COIN_STREAK_WINDOW_S;
    this.streak = Math.min(3, this.streak + 1);
    const mult = this.streak >= 3 ? 3 : this.streak === 2 ? 2 : 1;
    const gained = Math.max(1, Math.round(c.value * mult));

    this.store.addCoins(gained);
    this.audio?.playCoinStreakChime(mult);
    this.bus.emit('COIN_COLLECTED', {
      amount: gained,
      totalCoins: this.store.state.coins,
      streak: mult,
      isDiamond: false,
    });

    this.batchedAmount += gained;
    this.lastBatchPos.set(c.x, c.y + 1.0, c.z);
    if (this.batchTimer <= 0) {
      this.batchTimer = FLOAT_BATCH_WINDOW_S;
    }
  }

  private flushBatch(): void {
    if (this.batchedAmount <= 0) return;
    const label = this.streak >= 2 ? `+${this.batchedAmount} COINS ×${this.streak}` : `+${this.batchedAmount}`;
    this.bus.emit('FLOATING_TEXT_REQUEST', {
      text: label,
      color: '#fbbf24',
      position: {
        x: this.lastBatchPos.x,
        y: this.lastBatchPos.y,
        z: this.lastBatchPos.z,
      },
      scale: this.batchedAmount >= 8 ? 1.15 : 0.95,
    });
    this.batchedAmount = 0;
    this.batchTimer = 0;
  }

  private syncInstances(activeZones?: Record<ZoneId, boolean>): void {
    let coinCount = 0;
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i]!;
      if (!c.active) continue;
      if (activeZones && c.isBreadcrumb && activeZones[c.zone] === false) continue;
      const bob = Math.sin(this.elapsed * 3.5 + i * 0.4) * 0.1;
      const sparklePulse = 1 + Math.max(0, Math.sin(this.elapsed * 4.8 + i)) * 0.08;
      this.dummy.position.set(c.x, c.y + bob, c.z);
      this.dummy.rotation.set(0, this.elapsed * 2.8 + i * 0.5, 0);
      this.dummy.scale.setScalar(sparklePulse);
      this.dummy.updateMatrix();
      this.coinMesh.setMatrixAt(coinCount++, this.dummy.matrix);
    }
    this.coinMesh.count = coinCount;
    this.coinMesh.visible = coinCount > 0;
    if (coinCount > 0) this.coinMesh.instanceMatrix.needsUpdate = true;

    let diamondCount = 0;
    for (let i = 0; i < this.diamonds.length; i++) {
      const d = this.diamonds[i]!;
      if (!d.active) continue;
      const bob = Math.sin(this.elapsed * 2.6 + i) * 0.18;
      this.dummy.position.set(d.x, d.y + bob, d.z);
      this.dummy.rotation.set(0.25, this.elapsed * 1.9 + i, 0);
      this.dummy.scale.setScalar(1.0);
      this.dummy.updateMatrix();
      this.diamondMesh.setMatrixAt(diamondCount++, this.dummy.matrix);
    }
    this.diamondMesh.count = diamondCount;
    this.diamondMesh.visible = diamondCount > 0;
    if (diamondCount > 0) this.diamondMesh.instanceMatrix.needsUpdate = true;
  }
}
