import * as THREE from 'three';
import { LOBBY_BOT_PROFILES, type BotProfile } from '../data/botConfig';
import { PET_BY_ID } from '../data/petConfig';
import type { RivalBaseNode } from '../world/LevelLoader';

type BotPhase = 'outbound' | 'raiding' | 'returning';

export interface LeaderboardEntry {
  id: string;
  name: string;
  cashPerSec: number;
  isVip: boolean;
  isPlayer: boolean;
}

interface RuntimeBot {
  profile: BotProfile;
  homePos: THREE.Vector3;
  position: THREE.Vector3;
  yaw: number;
  phase: BotPhase;
  wpCursor: number;
  targetWpIndex: number;
  walkPhase: number;
  jumpTimer: number;
  jumpOffsetY: number;
  carryingRelic: boolean;
  waitTimer: number;
  petMesh: THREE.Mesh | null;
  cashPerSec: number;
  raidGoal: THREE.Vector3 | null;
}

const BOT_OUTLINE_MAT = new THREE.MeshBasicMaterial({
  color: 0x1d2433,
  side: THREE.BackSide,
});

export class LobbyBotManager {
  readonly group = new THREE.Group();

  private bots: RuntimeBot[] = [];
  private waypoints: THREE.Vector3[] = [];
  private torsoMesh: THREE.InstancedMesh | null = null;
  private torsoOutlineMesh: THREE.InstancedMesh | null = null;
  private headMesh: THREE.InstancedMesh | null = null;
  private headOutlineMesh: THREE.InstancedMesh | null = null;
  private legMesh: THREE.InstancedMesh | null = null;
  private legOutlineMesh: THREE.InstancedMesh | null = null;
  private armMesh: THREE.InstancedMesh | null = null;
  private armOutlineMesh: THREE.InstancedMesh | null = null;
  private hatMesh: THREE.InstancedMesh | null = null;
  private relicInstMesh: THREE.InstancedMesh | null = null;

  private dummy = new THREE.Object3D();
  private colorTmp = new THREE.Color();
  private elapsed = 0;
  private raidCooldown = 18;
  private playerRaidsEnabled = false;
  private onRivalRaid?: (raiderName: string) => void;

  setOnRivalRaid(cb: (raiderName: string) => void): void {
    this.onRivalRaid = cb;
  }

  setPlayerRaidsEnabled(enabled: boolean): void {
    this.playerRaidsEnabled = enabled;
  }

  isPlayerRaidsEnabled(): boolean {
    return this.playerRaidsEnabled;
  }

  constructor() {
    this.group.name = 'lobby_bots_root';
  }

  init(
    botParts: Map<string, THREE.BufferGeometry>,
    petGeometries: Map<string, THREE.BufferGeometry>,
    relicGeometries: Map<string, THREE.BufferGeometry>,
    rivalBases: Map<string, RivalBaseNode>,
    waypoints: THREE.Vector3[],
    paletteMaterial: THREE.MeshStandardMaterial
  ): void {
    this.group.clear();
    this.bots = [];
    this.waypoints =
      waypoints.length > 0
        ? waypoints
        : [new THREE.Vector3(0, 0, 18), new THREE.Vector3(0, 0, -10), new THREE.Vector3(0, 0, -35)];

    const torsoGeo = botParts.get('bot_torso') ?? new THREE.BoxGeometry(0.72, 0.70, 0.38);
    const headGeo = botParts.get('bot_head') ?? new THREE.BoxGeometry(0.48, 0.43, 0.48);
    const legGeo = botParts.get('bot_leg') ?? new THREE.BoxGeometry(0.35, 0.72, 0.35);
    const armGeo = botParts.get('bot_arm') ?? new THREE.BoxGeometry(0.33, 0.70, 0.33);
    const hatGeo = botParts.get('bot_hat') ?? new THREE.BoxGeometry(0.5, 0.24, 0.5);

    const instMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: paletteMaterial.map,
      roughness: 0.75,
      metalness: 0,
    });

    const count = LOBBY_BOT_PROFILES.length;
    this.torsoMesh = new THREE.InstancedMesh(torsoGeo, instMat, count);
    this.torsoOutlineMesh = new THREE.InstancedMesh(torsoGeo, BOT_OUTLINE_MAT, count);

    this.headMesh = new THREE.InstancedMesh(headGeo, paletteMaterial, count);
    this.headOutlineMesh = new THREE.InstancedMesh(headGeo, BOT_OUTLINE_MAT, count);

    this.legMesh = new THREE.InstancedMesh(legGeo, instMat, count * 2);
    this.legOutlineMesh = new THREE.InstancedMesh(legGeo, BOT_OUTLINE_MAT, count * 2);

    this.armMesh = new THREE.InstancedMesh(armGeo, instMat, count * 2);
    this.armOutlineMesh = new THREE.InstancedMesh(armGeo, BOT_OUTLINE_MAT, count * 2);

    this.hatMesh = new THREE.InstancedMesh(hatGeo, instMat, count);

    const relicGeo = relicGeometries.get('relic_gold_bar') ?? new THREE.BoxGeometry(0.5, 0.3, 0.3);
    this.relicInstMesh = new THREE.InstancedMesh(relicGeo, paletteMaterial, count);

    this.group.add(
      this.torsoMesh,
      this.torsoOutlineMesh,
      this.headMesh,
      this.headOutlineMesh,
      this.legMesh,
      this.legOutlineMesh,
      this.armMesh,
      this.armOutlineMesh,
      this.hatMesh,
      this.relicInstMesh
    );

    LOBBY_BOT_PROFILES.forEach((profile, idx) => {
      const baseNode = rivalBases.get(profile.rivalBaseId);
      const homePos = baseNode
        ? baseNode.position.clone().add(new THREE.Vector3(0, 0.4, 0))
        : new THREE.Vector3(-20 + idx * 5, 0.4, 30);

      let petMesh: THREE.Mesh | null = null;
      if (profile.petId) {
        const petCfg = PET_BY_ID[profile.petId];
        const petGeo = petCfg ? petGeometries.get(petCfg.meshName) : undefined;
        if (petGeo) {
          petMesh = new THREE.Mesh(petGeo, paletteMaterial);
          petMesh.scale.setScalar(profile.isVip ? 1.25 : 0.9);
          this.group.add(petMesh);
        }
      }

      const targetWpIndex = this.pickTargetIndex(profile.targetZone);
      const baseRate =
        (profile.targetZone === 3 ? 62 : profile.targetZone === 2 ? 22 : 6) +
        (profile.isVip ? 48 : idx * 2);
      this.bots.push({
        profile,
        homePos,
        position: homePos.clone(),
        yaw: 0,
        phase: profile.isVip ? 'returning' : 'outbound',
        wpCursor: idx % Math.max(1, Math.floor(this.waypoints.length / 2)),
        targetWpIndex,
        walkPhase: idx * 0.9,
        jumpTimer: 1.5 + idx * 0.4,
        jumpOffsetY: 0,
        carryingRelic: profile.isVip,
        waitTimer: idx * 0.6,
        petMesh,
        cashPerSec: baseRate,
        raidGoal: null,
      });

      this.colorTmp.setHex(profile.shirtHex);
      this.torsoMesh!.setColorAt(idx, this.colorTmp);
      this.armMesh!.setColorAt(idx * 2, this.colorTmp);
      this.armMesh!.setColorAt(idx * 2 + 1, this.colorTmp);

      this.colorTmp.setHex(profile.pantsHex);
      this.legMesh!.setColorAt(idx * 2, this.colorTmp);
      this.legMesh!.setColorAt(idx * 2 + 1, this.colorTmp);

      this.colorTmp.setHex(profile.hatHex);
      this.hatMesh!.setColorAt(idx, this.colorTmp);
    });

    for (const mesh of [this.torsoMesh, this.legMesh, this.armMesh, this.hatMesh]) {
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    this.syncInstances();
  }

  update(dt: number): void {
    this.elapsed += dt;
    const baseSpeed = 7.4;

    this.raidCooldown -= dt;
    if (this.raidCooldown <= 0 && this.bots.length >= 2) {
      this.raidCooldown = 26 + Math.random() * 14;
      const raider = this.bots.find((b) => b.phase === 'outbound' && b.wpCursor <= 1 && !b.carryingRelic);
      if (raider) {
        const rivals = this.bots.filter((other) => other !== raider);
        const victim = rivals[Math.floor(Math.random() * rivals.length)];
        if (victim) {
          raider.phase = 'raiding';
          raider.raidGoal = victim.homePos.clone();
          this.onRivalRaid?.(raider.profile.gamertag);
        }
      }
    }

    for (const bot of this.bots) {
      if (bot.waitTimer > 0) {
        bot.waitTimer -= dt;
        this.updateBotAttachments(bot, dt);
        continue;
      }

      const speed = baseSpeed * bot.profile.speedMultiplier * (bot.carryingRelic ? 0.85 : 1.0);
      const goal =
        bot.phase === 'raiding' && bot.raidGoal
          ? bot.raidGoal
          : bot.phase === 'outbound'
            ? this.waypoints[bot.wpCursor] ?? bot.homePos
            : bot.raidGoal === null && bot.wpCursor >= 0
              ? this.waypoints[bot.wpCursor]!
              : bot.homePos;

      const dx = goal.x - bot.position.x;
      const dz = goal.z - bot.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.75) {
        if (bot.phase === 'raiding') {
          bot.carryingRelic = true;
          bot.phase = 'returning';
          bot.wpCursor = -1;
          bot.raidGoal = null;
          bot.waitTimer = 0.45;
        } else if (bot.phase === 'outbound') {
          if (bot.wpCursor >= bot.targetWpIndex) {
            bot.carryingRelic = true;
            bot.phase = 'returning';
            bot.waitTimer = 0.4;
          } else {
            bot.wpCursor += 1;
          }
        } else {
          if (bot.wpCursor >= 0) {
            bot.wpCursor -= 1;
          } else {
            if (bot.carryingRelic) {
              bot.cashPerSec += bot.profile.targetZone === 3 ? 12 : bot.profile.targetZone === 2 ? 5 : 2;
            }
            bot.carryingRelic = false;
            bot.raidGoal = null;
            bot.phase = 'outbound';
            bot.wpCursor = 0;
            bot.targetWpIndex = this.pickTargetIndex(bot.profile.targetZone);
            bot.waitTimer = 1.2 + Math.random() * 1.4;
          }
        }
      } else {
        const step = Math.min(dist, speed * dt);
        bot.position.x += (dx / dist) * step;
        bot.position.z += (dz / dist) * step;
        bot.position.y = THREE.MathUtils.lerp(bot.position.y, goal.y, Math.min(1, 8 * dt));
        bot.yaw = Math.atan2(-dx, -dz);
        bot.walkPhase += dt * speed * 1.85;

        bot.jumpTimer -= dt;
        if (bot.jumpTimer <= 0) {
          bot.jumpTimer = 2.0 + Math.random() * 2.8;
        }
        bot.jumpOffsetY = bot.jumpTimer < 0.45 ? Math.sin((bot.jumpTimer / 0.45) * Math.PI) * 1.15 : 0;
      }

      this.updateBotAttachments(bot, dt);
    }

    this.syncInstances();
  }

  getBotLabels(): Array<{ text: string; position: THREE.Vector3; yOffset: number; isVip: boolean }> {
    return this.bots.map((b) => ({
      text: b.profile.gamertag,
      position: b.position,
      yOffset: 2.35 + b.jumpOffsetY,
      isVip: b.profile.isVip,
    }));
  }

  forEachBotPosition(cb: (x: number, y: number, z: number) => void): void {
    for (const b of this.bots) {
      cb(b.position.x, b.position.y, b.position.z);
    }
  }

  getLeaderboardEntries(playerCashPerSec: number, playerName = 'YOU'): LeaderboardEntry[] {
    const entries: LeaderboardEntry[] = [
      {
        id: 'player',
        name: playerName,
        cashPerSec: Math.round(playerCashPerSec),
        isVip: false,
        isPlayer: true,
      },
      ...this.bots.map((b) => ({
        id: b.profile.id,
        name: b.profile.gamertag,
        cashPerSec: Math.round(b.cashPerSec),
        isVip: b.profile.isVip,
        isPlayer: false,
      })),
    ];
    entries.sort((a, b) => b.cashPerSec - a.cashPerSec);
    return entries;
  }

  private pickTargetIndex(zone: 1 | 2 | 3): number {
    const maxIdx = Math.max(0, this.waypoints.length - 1);
    if (zone === 1) return Math.min(maxIdx, 2);
    if (zone === 2) return Math.min(maxIdx, Math.floor(maxIdx * 0.55));
    return Math.min(maxIdx, Math.floor(maxIdx * 0.72));
  }

  private updateBotAttachments(bot: RuntimeBot, dt: number): void {
    const py = bot.position.y + bot.jumpOffsetY;
    if (bot.petMesh) {
      const orbitAngle = bot.yaw + Math.PI * 0.75;
      bot.petMesh.position.set(
        bot.position.x - Math.sin(orbitAngle) * 1.15,
        py + 1.6 + Math.sin(this.elapsed * 3.4 + bot.walkPhase * 0.2) * 0.18,
        bot.position.z - Math.cos(orbitAngle) * 1.15
      );
      bot.petMesh.rotation.y += dt * 1.8;
    }
  }

  private syncInstances(): void {
    if (
      !this.torsoMesh ||
      !this.torsoOutlineMesh ||
      !this.headMesh ||
      !this.headOutlineMesh ||
      !this.legMesh ||
      !this.legOutlineMesh ||
      !this.armMesh ||
      !this.armOutlineMesh ||
      !this.hatMesh ||
      !this.relicInstMesh
    ) {
      return;
    }

    this.bots.forEach((bot, idx) => {
      const py = bot.position.y + bot.jumpOffsetY;
      const swing = bot.waitTimer > 0 ? 0 : Math.sin(bot.walkPhase) * 0.7;

      // Torso (y=1.07)
      this.dummy.position.set(bot.position.x, py + 1.07, bot.position.z);
      this.dummy.rotation.set(0, bot.yaw, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.torsoMesh!.setMatrixAt(idx, this.dummy.matrix);
      this.dummy.scale.setScalar(1.07);
      this.dummy.updateMatrix();
      this.torsoOutlineMesh!.setMatrixAt(idx, this.dummy.matrix);

      // Head (y=1.635) + Hat (y=1.85)
      this.dummy.position.set(bot.position.x, py + 1.635, bot.position.z);
      this.dummy.rotation.set(0, bot.yaw, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.headMesh!.setMatrixAt(idx, this.dummy.matrix);
      this.dummy.scale.setScalar(1.07);
      this.dummy.updateMatrix();
      this.headOutlineMesh!.setMatrixAt(idx, this.dummy.matrix);

      this.dummy.position.set(bot.position.x, py + 1.85, bot.position.z);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.hatMesh!.setMatrixAt(idx, this.dummy.matrix);

      const cosY = Math.cos(bot.yaw);
      const sinY = Math.sin(bot.yaw);

      // Hip pivots (y=0.72, x=±0.185)
      const legOffX = 0.185 * cosY;
      const legOffZ = -0.185 * sinY;

      this.dummy.position.set(bot.position.x - legOffX, py + 0.72, bot.position.z - legOffZ);
      this.dummy.rotation.set(swing, bot.yaw, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.legMesh!.setMatrixAt(idx * 2, this.dummy.matrix);
      this.dummy.scale.setScalar(1.08);
      this.dummy.updateMatrix();
      this.legOutlineMesh!.setMatrixAt(idx * 2, this.dummy.matrix);

      this.dummy.position.set(bot.position.x + legOffX, py + 0.72, bot.position.z + legOffZ);
      this.dummy.rotation.set(-swing, bot.yaw, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.legMesh!.setMatrixAt(idx * 2 + 1, this.dummy.matrix);
      this.dummy.scale.setScalar(1.08);
      this.dummy.updateMatrix();
      this.legOutlineMesh!.setMatrixAt(idx * 2 + 1, this.dummy.matrix);

      // Shoulder pivots (y=1.38, x=±0.535) — swing arms or carry overhead
      const armOffX = 0.535 * cosY;
      const armOffZ = -0.535 * sinY;
      const armRotL = bot.carryingRelic ? 2.75 : -swing * 0.9;
      const armRotR = bot.carryingRelic ? 2.75 : swing * 0.9;

      this.dummy.position.set(bot.position.x - armOffX, py + 1.38, bot.position.z - armOffZ);
      this.dummy.rotation.set(armRotL, bot.yaw, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.armMesh!.setMatrixAt(idx * 2, this.dummy.matrix);
      this.dummy.scale.setScalar(1.08);
      this.dummy.updateMatrix();
      this.armOutlineMesh!.setMatrixAt(idx * 2, this.dummy.matrix);

      this.dummy.position.set(bot.position.x + armOffX, py + 1.38, bot.position.z + armOffZ);
      this.dummy.rotation.set(armRotR, bot.yaw, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.armMesh!.setMatrixAt(idx * 2 + 1, this.dummy.matrix);
      this.dummy.scale.setScalar(1.08);
      this.dummy.updateMatrix();
      this.armOutlineMesh!.setMatrixAt(idx * 2 + 1, this.dummy.matrix);

      // Instanced carried relic
      if (bot.carryingRelic) {
        this.dummy.position.set(bot.position.x, py + 2.35, bot.position.z);
        this.dummy.rotation.set(0, this.elapsed * 2.2 + idx, 0);
        this.dummy.scale.set(1, 1, 1);
      } else {
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.set(0.001, 0.001, 0.001);
      }
      this.dummy.updateMatrix();
      this.relicInstMesh!.setMatrixAt(idx, this.dummy.matrix);
    });

    for (const mesh of [
      this.torsoMesh,
      this.torsoOutlineMesh,
      this.headMesh,
      this.headOutlineMesh,
      this.legMesh,
      this.legOutlineMesh,
      this.armMesh,
      this.armOutlineMesh,
      this.hatMesh,
      this.relicInstMesh,
    ]) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
