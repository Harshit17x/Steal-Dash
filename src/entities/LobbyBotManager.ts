import * as THREE from 'three';
import { groundedStep } from '../advanced/guide/NavGrid';
import { bakeOutline } from '../advanced/perf/OutlineBake';
import { LOBBY_BOT_PROFILES, type BotProfile } from '../data/botConfig';
import type { MutationType } from '../data/lootConfig';
import { companion } from './Companion';
import { FACE_CELL, type FaceExpression, type RivalBaseNode, type ZoneBounds, type ZoneId } from '../world/LevelLoader';

type BotPhase = 'outbound' | 'raiding' | 'raid_escape' | 'returning';

export interface StolenPlayerRelic {
  slotIndex: number;
  relicId: string;
  mutation: MutationType;
}

export interface BotRaidHooks {
  playerPos: THREE.Vector3;
  playerZone: ZoneId;
  zoneBounds?: ZoneBounds;
  playerPedestalPos: THREE.Vector3;
  hasPlayerRelics: () => boolean;
  stealFromPlayerPedestal: () => StolenPlayerRelic | null;
  restoreToPlayerPedestal: (stolen: StolenPlayerRelic) => void;
  awardRaidCoins: (coins: number) => void;
  onRaidStarted?: (raiderName: string, stolen: StolenPlayerRelic | null, raiderPos: THREE.Vector3) => void;
  onRaidResolved?: (defended: boolean, raiderName: string, stolenBack: boolean, coinBonus: number) => void;
  onRareBotFind?: (message: string) => void;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  cashPerSec: number;
  isVip: boolean;
  isPlayer: boolean;
}

/**
 * C2 (src/advanced/bots/RivalPlanner): optional NavGrid routing + relic choice.
 * Without a planner the bots keep the original waypoint behaviour.
 */
export interface BotPlanner {
  pickTarget(maxZone: 1 | 2 | 3, from: { x: number; z: number }): { x: number; y: number; z: number } | null;
  nextPoint(id: number, from: { x: number; y: number; z: number }, goal: { x: number; y: number; z: number }, dt: number): { x: number; y: number; z: number };
  forget?(id: number): void;
  isStranded?(id: number): boolean;
  heightAt?(x: number, z: number): number | null;
}

/** Adaptive difficulty: after this many raids lost in a row, rivals slow down. */
export const RAID_LOSS_STREAK_EASE = 3;
export const EASED_SPEED_SCALE = 0.85;

interface RuntimeBot {
  profile: BotProfile;
  active: boolean;
  homePos: THREE.Vector3;
  position: THREE.Vector3;
  yaw: number;
  phase: BotPhase;
  wpCursor: number;
  targetWpIndex: number;
  walkPhase: number;
  jumpOffsetY: number;
  carryingRelic: boolean;
  waitTimer: number;
  petMesh: THREE.Mesh | null;
  cashPerSec: number;
  completedRuns: number;
  ghostAlpha: number;
  raidGoal: THREE.Vector3 | null;
  /** C2: relic the bot is heading for (planner mode). */
  targetPos: THREE.Vector3 | null;
  stolenFromPlayer: StolenPlayerRelic | null;
  baseStoredRelic: StolenPlayerRelic | null;
}

export function resolvePointZoneXZ(pos: { x: number; z: number }, bounds: ZoneBounds): ZoneId {
  for (const id of ['z3', 'z2', 'z1', 'hub'] as const) {
    const b = bounds[id];
    if (pos.x >= b.minX && pos.x <= b.maxX && pos.z >= b.minZ && pos.z <= b.maxZ) {
      return id;
    }
  }
  return 'hub';
}

export function selectActiveBotsInZoneCap(
  positions: ReadonlyArray<{ x: number; z: number }>,
  playerZone: ZoneId,
  bounds: ZoneBounds
): boolean[] {
  let seenInZone = false;
  return positions.map((pos) => {
    const z = resolvePointZoneXZ(pos, bounds);
    if (playerZone !== 'hub' && z === playerZone) {
      if (seenInZone) return false;
      seenInZone = true;
    }
    return true;
  });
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
  private faceMesh: THREE.InstancedMesh | null = null;
  private legMesh: THREE.InstancedMesh | null = null;
  private legOutlineMesh: THREE.InstancedMesh | null = null;
  private armMesh: THREE.InstancedMesh | null = null;
  private armOutlineMesh: THREE.InstancedMesh | null = null;
  private hatMesh: THREE.InstancedMesh | null = null;
  private relicInstMesh: THREE.InstancedMesh | null = null;
  private rivalBaseRelicMesh: THREE.InstancedMesh | null = null;

  private dummy = new THREE.Object3D();
  private colorTmp = new THREE.Color();
  private elapsed = 0;
  private targetBotCount = 3;
  private raidCooldown = 195;
  private rareAnnounceCooldown = 35;
  private playerRaidsEnabled = false;
  private onRivalRaid?: (raiderName: string) => void;
  private planner: BotPlanner | null = null;
  private raidLossStreak = 0;
  /** C2 adaptive difficulty multiplier on rival speed. */
  speedScale = 1;

  setPlanner(planner: BotPlanner | null): void {
    this.planner = planner;
    for (const b of this.bots) b.targetPos = null;
  }

  /** Record a raid outcome for adaptive difficulty (also called internally). */
  noteRaidOutcome(playerDefended: boolean): void {
    if (playerDefended) {
      this.raidLossStreak = 0;
      this.speedScale = 1;
    } else {
      this.raidLossStreak++;
      if (this.raidLossStreak >= RAID_LOSS_STREAK_EASE) this.speedScale = EASED_SPEED_SCALE;
    }
  }

  getRaidLossStreak(): number {
    return this.raidLossStreak;
  }

  setOnRivalRaid(cb: (raiderName: string) => void): void {
    this.onRivalRaid = cb;
  }

  setTargetBotCount(count: number): void {
    const clamped = Math.max(3, Math.min(LOBBY_BOT_PROFILES.length, Math.round(count)));
    this.targetBotCount = clamped;
    this.bots.forEach((b, idx) => {
      b.active = idx < this.targetBotCount;
      if (b.petMesh) b.petMesh.visible = b.active;
    });
  }

  getActiveBotCount(): number {
    return this.bots.filter((b) => b.active).length;
  }

  getActiveRaidTarget(): { raiderName: string; position: THREE.Vector3; escaping: boolean; stolenAtBase: boolean } | null {
    const raider = this.bots.find((b) => b.active && (b.phase === 'raid_escape' || b.baseStoredRelic !== null));
    if (!raider) return null;
    if (raider.phase === 'raid_escape') {
      return { raiderName: raider.profile.gamertag, position: raider.position, escaping: true, stolenAtBase: false };
    }
    return { raiderName: raider.profile.gamertag, position: raider.homePos, escaping: false, stolenAtBase: true };
  }

  triggerRaidOnPlayer(hooks: BotRaidHooks): boolean {
    const raider = this.bots.find(
      (b) => b.active && b.phase !== 'raiding' && b.phase !== 'raid_escape' && !b.baseStoredRelic
    );
    if (!raider || !hooks.hasPlayerRelics()) return false;
    raider.phase = 'raiding';
    raider.carryingRelic = false;
    raider.waitTimer = 0;
    raider.raidGoal = hooks.playerPedestalPos.clone();
    hooks.onRaidStarted?.(raider.profile.gamertag, null, raider.position);
    return true;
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
    _petGeometries: Map<string, THREE.BufferGeometry>,
    relicGeometries: Map<string, THREE.BufferGeometry>,
    rivalBases: Map<string, RivalBaseNode>,
    waypoints: THREE.Vector3[],
    paletteMaterial: THREE.MeshStandardMaterial,
    facesTexture?: THREE.Texture
  ): void {
    this.group.clear();
    this.bots = [];
    this.faceMesh = null;
    this.waypoints =
      waypoints.length > 0
        ? waypoints
        : [new THREE.Vector3(-38, 0, 20), new THREE.Vector3(-78, 0, -20), new THREE.Vector3(0, 0, -55)];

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
    // C7: outlines baked into the part geometry (was 4 extra BackSide instanced meshes).
    const torsoBaked = bakeOutline(torsoGeo, 0.024);
    const headBaked = bakeOutline(headGeo, 0.024);
    const legBaked = bakeOutline(legGeo, 0.02);
    const armBaked = bakeOutline(armGeo, 0.02);
    this.torsoMesh = new THREE.InstancedMesh(torsoBaked, instMat, count);
    this.torsoOutlineMesh = new THREE.InstancedMesh(torsoGeo, BOT_OUTLINE_MAT, count);

    this.headMesh = new THREE.InstancedMesh(headBaked, paletteMaterial, count);
    this.headOutlineMesh = new THREE.InstancedMesh(headGeo, BOT_OUTLINE_MAT, count);

    this.legMesh = new THREE.InstancedMesh(legBaked, instMat, count * 2);
    this.legOutlineMesh = new THREE.InstancedMesh(legGeo, BOT_OUTLINE_MAT, count * 2);

    this.armMesh = new THREE.InstancedMesh(armBaked, instMat, count * 2);
    this.armOutlineMesh = new THREE.InstancedMesh(armGeo, BOT_OUTLINE_MAT, count * 2);

    for (const m of [this.torsoOutlineMesh, this.headOutlineMesh, this.legOutlineMesh, this.armOutlineMesh]) m.visible = false;

    this.hatMesh = new THREE.InstancedMesh(hatGeo, instMat, count);

    const relicGeo = relicGeometries.get('relic_gold_bar') ?? new THREE.BoxGeometry(0.5, 0.3, 0.3);
    this.relicInstMesh = new THREE.InstancedMesh(relicGeo, paletteMaterial, count);
    this.rivalBaseRelicMesh = new THREE.InstancedMesh(relicGeo, paletteMaterial, count);
    this.rivalBaseRelicMesh.castShadow = false;

    if (facesTexture) {
      const faceGeo = new THREE.PlaneGeometry(0.38, 0.34);
      const botFaceExprs: FaceExpression[] = ['happy', 'determined', 'smug', 'wink', 'cheer'];
      const faceOffsets = new Float32Array(count * 2);
      for (let i = 0; i < count; i += 1) {
        const expr = botFaceExprs[i % botFaceExprs.length]!;
        const [col, row] = FACE_CELL[expr];
        faceOffsets[i * 2] = col * 0.25;
        faceOffsets[i * 2 + 1] = row * 0.5;
      }
      faceGeo.setAttribute('aFaceUv', new THREE.InstancedBufferAttribute(faceOffsets, 2));
      const faceMat = new THREE.MeshBasicMaterial({
        map: facesTexture,
        transparent: true,
        alphaTest: 0.03,
        depthWrite: false,
        // Decal sits ~4 mm off the head: pull it forward in depth so it never z-fights.
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      faceMat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec2 aFaceUv;\nvarying vec2 vBotFaceOffset;')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\nvBotFaceOffset = aFaceUv;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vBotFaceOffset;')
          .replace(
            '#include <map_fragment>',
            `#ifdef USE_MAP
              vec2 scaledFaceUv = vec2(vMapUv.x * 0.25 + vBotFaceOffset.x, vMapUv.y * 0.5 + vBotFaceOffset.y);
              vec4 sampledDiffuseColor = texture2D( map, scaledFaceUv );
              diffuseColor *= sampledDiffuseColor;
            #endif`
          );
      };
      this.faceMesh = new THREE.InstancedMesh(faceGeo, faceMat, count);
      this.faceMesh.castShadow = false;
      this.group.add(this.faceMesh);
    }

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
      this.relicInstMesh,
      this.rivalBaseRelicMesh
    );

    this.dummy.rotation.order = 'YXZ';
    LOBBY_BOT_PROFILES.forEach((profile, idx) => {
      const baseNode = rivalBases.get(profile.rivalBaseId);
      const homePos = baseNode
        ? baseNode.position.clone().add(new THREE.Vector3(-2.45, -0.13, 0))
        : new THREE.Vector3(-20 + idx * 5, 0.4, 30);

      let petMesh: THREE.Mesh | null = null;
      if (profile.petId) {
        petMesh = companion(profile.petId, profile.isVip ? 'golden' : 'normal', false);
        petMesh.scale.setScalar(profile.isVip ? 0.94 : 0.81);
        petMesh.visible = idx < this.targetBotCount;
        this.group.add(petMesh);
      }

      const targetWpIndex = this.pickTargetIndex(profile.targetZone);
      const baseRate =
        (profile.targetZone === 3 ? 62 : profile.targetZone === 2 ? 22 : 6) +
        (profile.isVip ? 48 : idx * 2);
      this.bots.push({
        profile,
        active: idx < this.targetBotCount,
        homePos,
        position: homePos.clone(),
        yaw: 0,
        phase: profile.isVip ? 'returning' : 'outbound',
        wpCursor: idx % Math.max(1, Math.floor(this.waypoints.length / 2)),
        targetWpIndex,
        walkPhase: idx * 0.9,
        jumpOffsetY: 0,
        carryingRelic: profile.isVip,
        waitTimer: idx * 0.6,
        petMesh,
        cashPerSec: baseRate,
        completedRuns: profile.isVip ? 1 : 0,
        ghostAlpha: 1,
        raidGoal: null,
        targetPos: null,
        stolenFromPlayer: null,
        baseStoredRelic: null,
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

    if (this.faceMesh) this.faceMesh.instanceMatrix.needsUpdate = true;
    for (const mesh of [this.torsoMesh, this.legMesh, this.armMesh, this.hatMesh]) {
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    this.group.traverse(o => { if (o instanceof THREE.InstancedMesh) o.frustumCulled = false; });
    this.syncInstances();
  }

  update(dt: number, raidHooks?: BotRaidHooks): void {
    this.elapsed += dt;
    const baseSpeed = 6.8;

    if (this.rareAnnounceCooldown > 0) {
      this.rareAnnounceCooldown = Math.max(0, this.rareAnnounceCooldown - dt);
    }

    // Never raid the player in the first 3 min (180s): raidCooldown starts at 195s
    this.raidCooldown -= dt;
    if (this.raidCooldown <= 0 && this.bots.length >= 2) {
      this.raidCooldown = 195 + Math.random() * 45;
      if (raidHooks && raidHooks.hasPlayerRelics()) {
        this.triggerRaidOnPlayer(raidHooks);
      } else {
        const raider = this.bots.find((b) => b.active && b.phase === 'outbound' && b.wpCursor <= 1 && !b.carryingRelic);
        if (raider) {
          const rivals = this.bots.filter((other) => other.active && other !== raider);
          const victim = rivals[Math.floor(Math.random() * rivals.length)];
          if (victim) {
            raider.phase = 'raiding';
            raider.raidGoal = victim.homePos.clone();
            this.onRivalRaid?.(raider.profile.gamertag);
          }
        }
      }
    }

    // Enforce max 1 bot simultaneously inside player's active non-hub zone
    let occupiedZoneBot: RuntimeBot | null = null;
    if (raidHooks?.zoneBounds && raidHooks.playerZone !== 'hub') {
      for (const b of this.bots) {
        if (!b.active) continue;
        if (resolvePointZoneXZ(b.position, raidHooks.zoneBounds) === raidHooks.playerZone) {
          occupiedZoneBot = b;
          break;
        }
      }
    }

    for (const bot of this.bots) {
      if (!bot.active) continue;

      if (raidHooks) {
        // Intercept escaping raider -> immediate defense + 25 coin bonus!
        if (bot.phase === 'raid_escape' && bot.stolenFromPlayer) {
          const pDx = raidHooks.playerPos.x - bot.position.x;
          const pDz = raidHooks.playerPos.z - bot.position.z;
          if (pDx * pDx + pDz * pDz <= 3.24) {
            const recovered = bot.stolenFromPlayer;
            bot.stolenFromPlayer = null;
            bot.carryingRelic = false;
            bot.phase = 'returning';
            bot.waitTimer = 3.0;
            raidHooks.restoreToPlayerPedestal(recovered);
            raidHooks.awardRaidCoins(25);
            this.noteRaidOutcome(true);
            raidHooks.onRaidResolved?.(true, bot.profile.gamertag, false, 25);
            this.updateBotAttachments(bot, dt);
            continue;
          }
        }

        // Steal back stolen relic by running onto rival's base!
        if (bot.baseStoredRelic) {
          const bDx = raidHooks.playerPos.x - bot.homePos.x;
          const bDz = raidHooks.playerPos.z - bot.homePos.z;
          if (bDx * bDx + bDz * bDz <= 4.84) {
            const recovered = bot.baseStoredRelic;
            bot.baseStoredRelic = null;
            raidHooks.restoreToPlayerPedestal(recovered);
            raidHooks.awardRaidCoins(15);
            this.noteRaidOutcome(true);
            raidHooks.onRaidResolved?.(true, bot.profile.gamertag, true, 15);
          }
        }
      }

      if (bot.waitTimer > 0) {
        bot.waitTimer -= dt;
        this.updateBotAttachments(bot, dt);
        continue;
      }

      const speed = baseSpeed * bot.profile.speedMultiplier * (bot.carryingRelic ? 0.85 : 1.0) * this.speedScale;
      const botId = this.bots.indexOf(bot);
      if (this.planner && bot.phase === 'outbound' && !bot.targetPos && !bot.raidGoal) {
        const t = this.planner.pickTarget(bot.profile.targetZone, bot.position);
        if (t) bot.targetPos = new THREE.Vector3(t.x, t.y, t.z);
      }
      const plannedOutbound = this.planner !== null && bot.phase === 'outbound' && bot.targetPos !== null;
      const goal = plannedOutbound
        ? bot.targetPos!
        : this.planner !== null && bot.phase === 'returning' && bot.targetPos === null && bot.wpCursor < 0
          ? bot.homePos
          :
        bot.phase === 'raid_escape'
          ? bot.homePos
          : bot.phase === 'raiding' && bot.raidGoal
            ? bot.raidGoal
            : bot.phase === 'outbound'
              ? this.waypoints[bot.wpCursor] ?? bot.homePos
              : bot.raidGoal === null && bot.wpCursor >= 0
                ? this.waypoints[bot.wpCursor]!
                : bot.homePos;

      // Keep second bot out of the player's current non-hub zone
      if (
        raidHooks?.zoneBounds &&
        raidHooks.playerZone !== 'hub' &&
        occupiedZoneBot !== null &&
        occupiedZoneBot !== bot &&
        bot.phase !== 'raid_escape'
      ) {
        const goalZone = resolvePointZoneXZ(goal, raidHooks.zoneBounds);
        if (goalZone === raidHooks.playerZone) {
          bot.phase = 'returning';
          bot.targetPos = bot.raidGoal = null;
          bot.wpCursor = -1;
          this.updateBotAttachments(bot, dt);
          continue;
        }
      }

      const dx = goal.x - bot.position.x;
      const dz = goal.z - bot.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.75) {
        if (bot.phase === 'raiding') {
          if (raidHooks && bot.raidGoal && bot.raidGoal.distanceToSquared(raidHooks.playerPedestalPos) < 4.0) {
            const stolen = raidHooks.stealFromPlayerPedestal();
            if (stolen) {
              bot.stolenFromPlayer = stolen;
              bot.carryingRelic = true;
              bot.phase = 'raid_escape';
              bot.waitTimer = 0.25;
              raidHooks.onRaidStarted?.(bot.profile.gamertag, stolen, bot.position);
            } else {
              bot.phase = 'returning';
              bot.wpCursor = -1;
            }
          } else {
            bot.carryingRelic = true;
            bot.phase = 'returning';
            bot.wpCursor = -1;
            bot.raidGoal = null;
            bot.waitTimer = 0.45;
          }
        } else if (bot.phase === 'raid_escape') {
          if (bot.stolenFromPlayer) {
            bot.baseStoredRelic = bot.stolenFromPlayer;
            bot.stolenFromPlayer = null;
            if (raidHooks) this.noteRaidOutcome(false);
            raidHooks?.onRaidResolved?.(false, bot.profile.gamertag, false, 0);
          }
          bot.carryingRelic = false;
          bot.raidGoal = null;
          bot.phase = 'outbound';
          bot.wpCursor = 0;
          bot.waitTimer = 2.0;
        } else if (bot.phase === 'outbound') {
          if (plannedOutbound || bot.wpCursor >= bot.targetWpIndex) {
            if (plannedOutbound) {
              bot.targetPos = null;
              bot.wpCursor = -1; // planner mode walks straight home on the NavGrid
            }
            bot.carryingRelic = true;
            bot.phase = 'returning';
            bot.waitTimer = 0.4;
            if (this.rareAnnounceCooldown <= 0 && bot.profile.targetZone >= 2 && raidHooks?.onRareBotFind) {
              this.rareAnnounceCooldown = 95;
              const rareLabel =
                bot.profile.targetZone === 3 ? 'DIAMOND Void Diamond' : 'GOLDEN Jade Idol';
              raidHooks.onRareBotFind(`${bot.profile.gamertag} found a ${rareLabel}!`);
            }
          } else {
            bot.wpCursor += 1;
          }
        } else {
          if (bot.wpCursor >= 0) {
            bot.wpCursor -= 1;
          } else {
            if (bot.carryingRelic) {
              bot.completedRuns += 1;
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
        // C2: steer along the NavGrid route when a planner is installed.
        const wp = this.planner ? this.planner.nextPoint(botId, bot.position, goal, dt) : goal;
        if (this.planner?.isStranded?.(botId) && (bot.phase === 'outbound' || bot.phase === 'raiding')) {
          this.planner.forget?.(botId);
          bot.phase = 'returning';
          bot.targetPos = bot.raidGoal = null;
          bot.wpCursor = -1;
          bot.waitTimer = 0.3;
          continue;
        }
        const wdx = wp.x - bot.position.x;
        const wdz = wp.z - bot.position.z;
        const wdist = Math.hypot(wdx, wdz);
        const dirX = wdist > 1e-4 ? wdx / wdist : dx / dist;
        const dirZ = wdist > 1e-4 ? wdz / wdist : dz / dist;
        const step = Math.min(this.planner ? wdist : dist, speed * dt);
        let nx = bot.position.x + dirX * step;
        let nz = bot.position.z + dirZ * step;

        // Yield 2m corridor & ghost fade to 50% alpha within 1.5m of player (except active thief)
        if (raidHooks && bot.phase !== 'raid_escape') {
          const pDx = bot.position.x - raidHooks.playerPos.x;
          const pDz = bot.position.z - raidHooks.playerPos.z;
          const pDist = Math.hypot(pDx, pDz);
          bot.ghostAlpha = pDist < 1.5 ? 0.5 : 1.0;
          if (pDist < 2.4 && pDist > 0.05) {
            // Step laterally perpendicular to path so doorway/lanes stay clear
            const sideSign = pDx * -dirZ + pDz * dirX >= 0 ? 1 : -1;
            nx += -dirZ * sideSign * 2.2 * dt;
            nz += dirX * sideSign * 2.2 * dt;
          }
        } else {
          bot.ghostAlpha = 1.0;
        }

        // Separate in lanes, rejecting sidesteps off a bridge or into a wall.
        for (const other of this.bots) {
          if (!other.active || other === bot) continue;
          const ax = nx - other.position.x, az = nz - other.position.z;
          const gap = Math.hypot(ax, az);
          if (gap > 1.15) continue;
          const push = (1.15 - gap) * 2.7 * dt * (az * dirX - ax * dirZ >= 0 ? 1 : -1);
          nx -= dirZ * push;
          nz += dirX * push;
        }
        let floor = wp.y;
        if (this.planner?.heightAt) {
          const move = groundedStep(this.planner, bot.position, nx, nz);
          if (!move) {
            this.planner.forget?.(botId);
            bot.waitTimer = 0.1;
            this.updateBotAttachments(bot, dt);
            continue;
          }
          nx = move.x;
          nz = move.z;
          floor = move.y;
        }
        bot.walkPhase += Math.hypot(nx - bot.position.x, nz - bot.position.z) * 1.85;
        bot.position.set(nx, THREE.MathUtils.damp(bot.position.y, floor, 16, dt), nz);
        const turn = Math.atan2(-dirX, -dirZ) - bot.yaw;
        bot.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-14 * dt));

        // Keep the feet on the road. Only bob as the bot takes a stride.
        bot.jumpOffsetY = 0.052 * Math.abs(Math.sin(bot.walkPhase));
      }

      this.updateBotAttachments(bot, dt);
    }

    this.syncInstances();
  }

  getBotLabels(): Array<{ text: string; position: THREE.Vector3; yOffset: number; isVip: boolean }> {
    return this.bots
      .filter((b) => b.active)
      .map((b) => ({
        text: b.profile.gamertag,
        position: b.position,
        yOffset: 2.35 + b.jumpOffsetY,
        isVip: b.profile.isVip,
      }));
  }

  forEachBotPosition(cb: (x: number, y: number, z: number) => void): void {
    for (const b of this.bots) {
      if (b.active) cb(b.position.x, b.position.y, b.position.z);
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
      ...this.bots
        .filter((b) => b.active)
        .map((b) => ({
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
        py + (bot.profile.petId === 'blocky_pup' || bot.profile.petId === 'mint_kitty'
          ? 0.36 + Math.abs(Math.sin(bot.walkPhase)) * 0.14
          : 1.12 + Math.sin(this.elapsed * 3.4 + bot.walkPhase * 0.2) * 0.18),
        bot.position.z - Math.cos(orbitAngle) * 1.15
      );
      const turn = bot.yaw - bot.petMesh.rotation.y;
      bot.petMesh.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-9 * dt));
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
      if (!bot.active) {
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.set(0.001, 0.001, 0.001);
        this.dummy.updateMatrix();
        this.torsoMesh!.setMatrixAt(idx, this.dummy.matrix);
        this.torsoOutlineMesh!.setMatrixAt(idx, this.dummy.matrix);
        this.headMesh!.setMatrixAt(idx, this.dummy.matrix);
        this.headOutlineMesh!.setMatrixAt(idx, this.dummy.matrix);
        this.hatMesh!.setMatrixAt(idx, this.dummy.matrix);
        if (this.faceMesh) this.faceMesh.setMatrixAt(idx, this.dummy.matrix);
        this.legMesh!.setMatrixAt(idx * 2, this.dummy.matrix);
        this.legMesh!.setMatrixAt(idx * 2 + 1, this.dummy.matrix);
        this.legOutlineMesh!.setMatrixAt(idx * 2, this.dummy.matrix);
        this.legOutlineMesh!.setMatrixAt(idx * 2 + 1, this.dummy.matrix);
        this.armMesh!.setMatrixAt(idx * 2, this.dummy.matrix);
        this.armMesh!.setMatrixAt(idx * 2 + 1, this.dummy.matrix);
        this.armOutlineMesh!.setMatrixAt(idx * 2, this.dummy.matrix);
        this.armOutlineMesh!.setMatrixAt(idx * 2 + 1, this.dummy.matrix);
        this.relicInstMesh!.setMatrixAt(idx, this.dummy.matrix);
        this.rivalBaseRelicMesh?.setMatrixAt(idx, this.dummy.matrix);
        return;
      }
      const py = bot.position.y + bot.jumpOffsetY;
      const swing = bot.waitTimer > 0 ? 0 : Math.sin(bot.walkPhase) * 0.7;
      const gScale = bot.ghostAlpha < 0.9 ? 0.86 : 1.0;

      // Torso (y=1.07)
      this.dummy.position.set(bot.position.x, py + 1.07, bot.position.z);
      this.dummy.rotation.set(0, bot.yaw, 0);
      this.dummy.scale.setScalar(gScale);
      this.dummy.updateMatrix();
      this.torsoMesh!.setMatrixAt(idx, this.dummy.matrix);
      this.dummy.scale.setScalar(1.07 * gScale);
      this.dummy.updateMatrix();
      this.torsoOutlineMesh!.setMatrixAt(idx, this.dummy.matrix);

      // Head (y=1.635) + Hat (y=1.85)
      this.dummy.position.set(bot.position.x, py + 1.635, bot.position.z);
      this.dummy.rotation.set(0, bot.yaw, 0);
      this.dummy.scale.setScalar(gScale);
      this.dummy.updateMatrix();
      this.headMesh!.setMatrixAt(idx, this.dummy.matrix);
      this.dummy.scale.setScalar(1.07 * gScale);
      this.dummy.updateMatrix();
      this.headOutlineMesh!.setMatrixAt(idx, this.dummy.matrix);

      this.dummy.position.set(bot.position.x, py + 1.85, bot.position.z);
      this.dummy.scale.setScalar(gScale);
      this.dummy.updateMatrix();
      this.hatMesh!.setMatrixAt(idx, this.dummy.matrix);

      if (this.faceMesh) {
        const cosFace = Math.cos(bot.yaw);
        const sinFace = Math.sin(bot.yaw);
        this.dummy.position.set(
          bot.position.x - 0.244 * sinFace,
          py + 1.625,
          bot.position.z - 0.244 * cosFace
        );
        this.dummy.rotation.set(0, bot.yaw + Math.PI, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.faceMesh.setMatrixAt(idx, this.dummy.matrix);
      }

      const cosY = Math.cos(bot.yaw);
      const sinY = Math.sin(bot.yaw);

      // Hip pivots (y=0.86, x=±0.14) — must match bot_leg in characters.glb (build_assets.py PLAYER_HIP_*)
      const legOffX = 0.14 * cosY;
      const legOffZ = -0.14 * sinY;

      this.dummy.position.set(bot.position.x - legOffX, py + 0.86, bot.position.z - legOffZ);
      this.dummy.rotation.set(swing, bot.yaw, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.legMesh!.setMatrixAt(idx * 2, this.dummy.matrix);
      this.dummy.scale.setScalar(1.08);
      this.dummy.updateMatrix();
      this.legOutlineMesh!.setMatrixAt(idx * 2, this.dummy.matrix);

      this.dummy.position.set(bot.position.x + legOffX, py + 0.86, bot.position.z + legOffZ);
      this.dummy.rotation.set(-swing, bot.yaw, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.legMesh!.setMatrixAt(idx * 2 + 1, this.dummy.matrix);
      this.dummy.scale.setScalar(1.08);
      this.dummy.updateMatrix();
      this.legOutlineMesh!.setMatrixAt(idx * 2 + 1, this.dummy.matrix);

      // Shoulder pivots (y=1.38, x=±0.41; PLAYER_SHOULDER_X) — swing arms or carry overhead
      const armOffX = 0.41 * cosY;
      const armOffZ = -0.41 * sinY;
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

      // Instanced carried relic + Rival base pedestal relic display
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

      if (this.rivalBaseRelicMesh) {
        if (bot.completedRuns > 0 || bot.baseStoredRelic) {
          this.dummy.position.set(
            bot.homePos.x,
            bot.homePos.y + 2.8 + Math.sin(this.elapsed * 2.4 + idx) * 0.14,
            bot.homePos.z
          );
          this.dummy.rotation.set(0, this.elapsed * 1.8 + idx, 0);
          this.dummy.scale.setScalar(bot.baseStoredRelic ? 1.35 : 0.95);
        } else {
          this.dummy.position.set(0, -100, 0);
          this.dummy.scale.set(0.001, 0.001, 0.001);
        }
        this.dummy.updateMatrix();
        this.rivalBaseRelicMesh.setMatrixAt(idx, this.dummy.matrix);
      }
    });

    if (this.faceMesh) this.faceMesh.instanceMatrix.needsUpdate = true;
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
      this.rivalBaseRelicMesh,
    ]) {
      if (mesh) mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
