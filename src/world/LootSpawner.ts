import * as THREE from 'three';
import type { EventBus, HeldLoot } from '../core/EventBus';
import {
  getEffectiveCashPerSec,
  isLegendaryOrHigher,
  MUTATIONS,
  RARITY_COLORS,
  RARITY_RANK,
  RELIC_BY_ID,
  RELICS,
  rollMutation,
  rollRelicForZone,
  rollRelicForZoneWeighted,
  type MutationType,
  type Rarity,
  type RelicConfig,
} from '../data/lootConfig';
import type { GameStore } from '../state/GameStore';
import type { PlayerController } from '../entities/PlayerController';
import type { ZoneId } from './LevelLoader';

/**
 * V4 D2: street slots are capped — the best relics live in the parkour vault
 * cages. Z1 streets top out at uncommon, Z2 at rare, Z3 at epic.
 */
export const STREET_MAX_RANK: Record<1 | 2 | 3, number> = {
  1: RARITY_RANK.uncommon,
  2: RARITY_RANK.rare,
  3: RARITY_RANK.epic,
};

/** Vault cage restock time after a theft (s). */
export const VAULT_RESPAWN_BY_ZONE: Record<1 | 2 | 3, number> = { 1: 45, 2: 60, 3: 80 };

/** Roll a street relic under the zone cap (re-rolls, then falls back to the best allowed). */
export function rollStreetRelic(zone: 1 | 2 | 3, distFromHub: number, nightBoost: number, rng: () => number = Math.random): RelicConfig {
  const cap = STREET_MAX_RANK[zone];
  for (let i = 0; i < 12; i++) {
    const r = rollRelicNightAware(zone, distFromHub, nightBoost, rng);
    if (RARITY_RANK[r.rarity] <= cap) return r;
  }
  const allowed = RELICS.filter((r) => (r.zoneWeights[zone] ?? 0) > 0 && RARITY_RANK[r.rarity] <= cap);
  return allowed[allowed.length - 1] ?? RELICS[0]!;
}

/**
 * Roll a cage relic: any relic of the cage's rarities, weighted toward the
 * lower listed rarity (3 : 1), and toward cheaper relics within a rarity.
 */
export function rollVaultRelic(rarities: readonly Rarity[], rng: () => number = Math.random, topBias = 1): RelicConfig {
  const pool: { r: RelicConfig; w: number }[] = [];
  rarities.forEach((rar, i) => {
    const list = RELICS.filter((r) => r.rarity === rar).sort((a, b) => a.baseCashPerSec - b.baseCashPerSec);
    list.forEach((r, j) => pool.push({ r, w: (i === 0 ? 3 : 1 * topBias) * (j === 0 ? 1.6 : 1) }));
  });
  if (pool.length === 0) return RELICS[0]!;
  const total = pool.reduce((a, x) => a + x.w, 0);
  let roll = rng() * total;
  for (const x of pool) {
    roll -= x.w;
    if (roll <= 0) return x.r;
  }
  return pool[pool.length - 1]!.r;
}

export interface VaultSpawn {
  zone: 1 | 2 | 3;
  pos: THREE.Vector3;
  courseId: string;
  rarities: readonly Rarity[];
}

/** C3: at night (boost ≥ 0.5) roll twice and keep the rarer relic (~2× odds for rare tiers). */
export function rollRelicNightAware(zone: 1 | 2 | 3, distFromHub: number, nightBoost: number, rng: () => number = Math.random): RelicConfig {
  const a = rollRelicForZoneWeighted(zone, distFromHub, rng);
  if (nightBoost < 0.5) return a;
  const b = rollRelicForZoneWeighted(zone, distFromHub, rng);
  return RARITY_RANK[b.rarity] > RARITY_RANK[a.rarity] ? b : a;
}

interface SpawnSlot {
  zone: 1 | 2 | 3;
  position: THREE.Vector3;
  active: boolean;
  respawnTimer: number;
  despawnTimer: number;
  spawnBeamTimer: number;
  isTutorialTarget: boolean;
  relic: RelicConfig | null;
  mutation: MutationType;
  /** V4 D2: set for relic cages inside parkour vaults. */
  vault?: { courseId: string; rarities: readonly Rarity[] };
}

/** Read-only view of a relic spawn slot for the interaction system (C6). */
export interface RelicSlotView {
  index: number;
  zone: 1 | 2 | 3;
  position: THREE.Vector3;
  active: boolean;
  relic: RelicConfig | null;
  mutation: MutationType;
  isTutorialTarget: boolean;
  /** V4 D2: vault course id for cage slots (undefined on the street). */
  vaultId?: string;
}

export interface DroppedRelic {
  loot: HeldLoot;
  position: THREE.Vector3;
  ttl: number;
  maxTtl: number;
}

const RESPAWN_BY_ZONE: Record<1 | 2 | 3, number> = {
  1: 4.0,
  2: 7.0,
  3: 11.0,
};

const DESPAWN_BY_ZONE: Record<1 | 2 | 3, number> = {
  1: 45.0,
  2: 60.0,
  3: 75.0,
};

const RARITY_WAVE_INTERVAL_S = 90.0;

export class LootSpawner {
  readonly group = new THREE.Group();
  private slots: SpawnSlot[] = [];
  private droppedRelics: DroppedRelic[] = [];
  /**
   * 'auto' = walk-over pickup (legacy, default). 'interact' = relics are stolen
   * through the C6 interaction system (hold F). Dropped relics stay walk-over.
   */
  pickupMode: 'auto' | 'interact' = 'auto';
  /** C3 night (0..1): at night relics roll twice and keep the rarer; epic+ beams stand taller. */
  nightBoost = 0;
  private lastOnZone3HighLoot: (() => void) | undefined;
  private lastActiveZones: Record<ZoneId, boolean> | undefined;
  private overviewZone: ZoneId | null = null;

  setOverview(zone: ZoneId | null): void {
    this.overviewZone = zone;
    this.slotColorsDirty = true;
    this.syncVisuals(this.lastActiveZones);
  }
  private relicInstMeshes = new Map<string, THREE.InstancedMesh>();
  private standMesh: THREE.InstancedMesh | null = null;
  private beamMesh: THREE.InstancedMesh | null = null;
  private dropRingMesh: THREE.InstancedMesh | null = null;
  private dummy = new THREE.Object3D();
  private colorTmp = new THREE.Color();
  private readonly countsMap = new Map<string, number>();
  private slotColorsDirty = true;
  private elapsed = 0;
  private waveTimer = RARITY_WAVE_INTERVAL_S;

  constructor(private store: GameStore, private bus: EventBus) {
    this.group.name = 'loot_spawner_root';
  }

  init(
    spawnsZ1: THREE.Vector3[],
    spawnsZ2: THREE.Vector3[],
    spawnsZ3: THREE.Vector3[],
    relicGeometries: Map<string, THREE.BufferGeometry>,
    paletteMaterial: THREE.MeshStandardMaterial,
    vaultSpawns: readonly VaultSpawn[] = []
  ): void {
    this.group.clear();
    this.slots = [];
    this.droppedRelics = [];
    this.relicInstMeshes.clear();
    this.dropRingMesh = null;

    const allSpawns: Array<{ zone: 1 | 2 | 3; pos: THREE.Vector3; vault?: VaultSpawn }> = [
      ...spawnsZ1.map((pos) => ({ zone: 1 as const, pos })),
      ...spawnsZ2.map((pos) => ({ zone: 2 as const, pos })),
      ...spawnsZ3.map((pos) => ({ zone: 3 as const, pos })),
      ...vaultSpawns.map((v) => ({ zone: v.zone, pos: v.pos, vault: v })),
    ];

    if (allSpawns.length === 0) return;

    // Glowing display stands under every relic spawn
    const standGeo = new THREE.CylinderGeometry(0.54, 0.64, 0.22, 10);
    standGeo.translate(0, -0.35, 0);
    const standMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.75,
      metalness: 0,
    });
    this.standMesh = new THREE.InstancedMesh(standGeo, standMat, allSpawns.length);
    this.standMesh.castShadow = false;
    this.standMesh.receiveShadow = true;
    this.group.add(this.standMesh);

    const beamGeo = new THREE.CylinderGeometry(0.16, 0.44, 11.0, 8, 1, true);
    beamGeo.translate(0, 5.5, 0);
    const beamMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.78,
      roughness: 0.45,
      metalness: 0,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    beamMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        #ifdef USE_INSTANCING_COLOR
          totalEmissiveRadiance *= vColor.rgb;
        #endif`
      );
    };
    this.beamMesh = new THREE.InstancedMesh(beamGeo, beamMat, allSpawns.length);
    this.beamMesh.castShadow = false;
    this.group.add(this.beamMesh);

    const dropRingGeo = new THREE.RingGeometry(0.55, 0.92, 18);
    dropRingGeo.rotateX(-Math.PI / 2);
    const dropRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.dropRingMesh = new THREE.InstancedMesh(dropRingGeo, dropRingMat, 8);
    this.dropRingMesh.castShadow = false;
    this.dropRingMesh.count = 0;
    this.dropRingMesh.visible = false;
    this.group.add(this.dropRingMesh);

    // One InstancedMesh per relic mesh type (batched across all 17 slots)
    const fallbackGeo = relicGeometries.values().next().value ?? new THREE.BoxGeometry(0.6, 0.6, 0.6);
    const seenMeshNames = new Set(RELICS.map((r) => r.meshName));
    for (const meshName of seenMeshNames) {
      const geo = relicGeometries.get(meshName) ?? fallbackGeo;
      const inst = new THREE.InstancedMesh(geo, paletteMaterial, allSpawns.length);
      inst.castShadow = true;
      inst.count = 0;
      this.relicInstMeshes.set(meshName, inst);
      this.group.add(inst);
    }

    allSpawns.forEach((item, idx) => {
      const slot: SpawnSlot = {
        zone: item.zone,
        position: item.pos.clone(),
        active: false,
        respawnTimer: idx * 0.15,
        despawnTimer: DESPAWN_BY_ZONE[item.zone],
        spawnBeamTimer: 0,
        isTutorialTarget: false,
        relic: null,
        mutation: 'normal',
        vault: item.vault ? { courseId: item.vault.courseId, rarities: item.vault.rarities } : undefined,
      };
      this.spawnIntoSlot(slot, false);
      this.slots.push(slot);
    });

    this.syncVisuals();
  }

  forceTutorialGoldBar(): THREE.Vector3 | null {
    const slot = this.slots.find((s) => s.zone === 1 && !s.vault);
    const goldBar = RELIC_BY_ID['gold_bar'];
    if (!slot || !goldBar) return null;
    slot.relic = goldBar;
    slot.mutation = 'normal';
    slot.active = true;
    slot.respawnTimer = 0;
    slot.despawnTimer = 9999;
    slot.isTutorialTarget = true;
    this.slotColorsDirty = true;
    this.syncVisuals();
    return slot.position.clone();
  }

  getTutorialTargetPosition(): THREE.Vector3 | null {
    const tutorialSlot = this.slots.find((s) => s.isTutorialTarget && s.active);
    if (tutorialSlot) return tutorialSlot.position.clone();
    const z1Active = this.slots.find((s) => s.zone === 1 && s.active);
    return z1Active ? z1Active.position.clone() : null;
  }

  spawnDroppedRelic(loot: HeldLoot, pos: { x: number; y: number; z: number }, ttl = 8.0): DroppedRelic {
    if (this.droppedRelics.length >= 8) {
      this.droppedRelics.shift();
    }
    const drop: DroppedRelic = {
      loot,
      position: new THREE.Vector3(pos.x, Math.max(0.5, pos.y + 0.15), pos.z),
      ttl,
      maxTtl: ttl,
    };
    this.droppedRelics.push(drop);
    return drop;
  }

  /** Live list; `position` may be driven by physics (Claude-track relic toss). */
  getDroppedRelics(): readonly DroppedRelic[] {
    return this.droppedRelics;
  }

  /** Slots for the interaction system; positions are live references. */
  getRelicSlots(): RelicSlotView[] {
    return this.slots.map((s, index) => ({
      index,
      get zone() { return s.zone; },
      get position() { return s.position; },
      get active() { return s.active; },
      get relic() { return s.relic; },
      get mutation() { return s.mutation; },
      get isTutorialTarget() { return s.isTutorialTarget; },
      get vaultId() { return s.vault?.courseId; },
    }));
  }

  /** True if the slot holds a relic that can be stolen right now (zone not culled). */
  isSlotStealable(index: number): boolean {
    const s = this.slots[index];
    if (!s || !s.active || !s.relic || !this.store.canCarryMore()) return false;
    const zKey: ZoneId = s.zone === 1 ? 'z1' : s.zone === 2 ? 'z2' : 'z3';
    return !(this.lastActiveZones && this.lastActiveZones[zKey] === false);
  }

  /** Steal the relic in a slot (interaction system). Returns false if it can't be taken. */
  tryPickupSlot(index: number): boolean {
    if (!this.isSlotStealable(index)) return false;
    this.pickupSlot(this.slots[index]!, this.lastOnZone3HighLoot);
    return true;
  }

  /**
   * V4 D2: put a cage relic back (the player fell or was zapped in the vault
   * while carrying it). Returns false if the cage already restocked.
   */
  returnToVault(courseId: string, loot: HeldLoot): boolean {
    const slot = this.slots.find((s) => s.vault?.courseId === courseId);
    const relic = RELIC_BY_ID[loot.relicId];
    if (!slot || !relic || slot.active) return false;
    slot.relic = relic;
    slot.mutation = loot.mutation;
    slot.active = true;
    slot.respawnTimer = 0;
    this.slotColorsDirty = true;
    this.syncVisuals();
    return true;
  }

  getDroppedRelicCount(): number {
    return this.droppedRelics.length;
  }

  getActiveSpawnBeamCount(): number {
    let n = 0;
    for (const s of this.slots) {
      if (s.active && s.spawnBeamTimer > 0) n += 1;
    }
    return n;
  }

  forceSlotMutationForTest(slotIdx: number, mutation: MutationType): void {
    const slot = this.slots[slotIdx];
    if (!slot || !slot.relic) return;
    slot.mutation = mutation;
    slot.active = true;
    slot.spawnBeamTimer = mutation !== 'normal' ? 5.0 : 0;
    this.slotColorsDirty = true;
    this.syncVisuals();
  }

  forEachActiveSlot(cb: (x: number, y: number, z: number) => void): void {
    for (const s of this.slots) {
      if (s.active) cb(s.position.x, Math.max(0, s.position.y - 0.35), s.position.z);
    }
  }

  getNearestActiveRelicPosition(from: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 | null {
    let best: SpawnSlot | null = null;
    let bestD2 = Infinity;
    for (const s of this.slots) {
      if (!s.active || !s.relic) continue;
      const dx = s.position.x - from.x;
      const dz = s.position.z - from.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = s;
      }
    }
    return best ? out.copy(best.position) : null;
  }

  triggerRaritySpawnWave(): void {
    // V4 D2: the rare-relic wave refills the vault cages with their best rarity.
    const cages = this.slots.filter((s) => s.vault && s.zone >= 2);
    if (cages.length > 0) {
      for (const slot of cages) {
        const v = slot.vault!;
        const relic = rollVaultRelic(v.rarities, Math.random, 3);
        slot.relic = relic;
        slot.mutation = rollMutation(Math.random, this.store.goldenHourRemaining > 0 ? 2.0 : 1.0);
        slot.active = true;
        slot.respawnTimer = 0;
        this.slotColorsDirty = true;
        this.bus.emit('RARE_LOOT_SPAWNED', { relicName: relic.name, rarity: relic.rarity, zone: slot.zone });
      }
      this.syncVisuals();
      return;
    }
    const candidates = this.slots.filter((s) => s.zone >= 2 && !s.isTutorialTarget);
    if (candidates.length === 0) return;

    const picked: SpawnSlot[] = [];
    const z3 = candidates.filter((s) => s.zone === 3);
    const z2 = candidates.filter((s) => s.zone === 2);
    if (z3.length > 0) picked.push(z3[Math.floor(Math.random() * z3.length)]!);
    if (z2.length > 0) picked.push(z2[Math.floor(Math.random() * z2.length)]!);

    const specialOddsMult = this.store.goldenHourRemaining > 0 ? 2.0 : 1.0;
    for (const slot of picked) {
      let relic = rollRelicForZone(slot.zone);
      // Guarantee at least Rare in Z2 or Legendary+ in Z3 during wave
      for (let attempt = 0; attempt < 8; attempt += 1) {
        if (slot.zone === 3 && isLegendaryOrHigher(relic.rarity)) break;
        if (slot.zone === 2 && (relic.rarity === 'rare' || relic.rarity === 'epic' || isLegendaryOrHigher(relic.rarity))) {
          break;
        }
        relic = rollRelicForZone(slot.zone);
      }
      slot.relic = relic;
      slot.mutation = rollMutation(Math.random, specialOddsMult);
      slot.active = true;
      slot.respawnTimer = 0;
      slot.despawnTimer = DESPAWN_BY_ZONE[slot.zone];
      this.slotColorsDirty = true;

      this.bus.emit('RARE_LOOT_SPAWNED', {
        relicName: relic.name,
        rarity: relic.rarity,
        zone: slot.zone,
      });
    }
    this.syncVisuals();
  }

  update(
    dt: number,
    player: PlayerController,
    onZone3HighLoot?: () => void,
    activeZones?: Record<ZoneId, boolean>,
    pickupRangeBonus = 0,
    recoverDrops = true
  ): void {
    this.lastOnZone3HighLoot = onZone3HighLoot;
    this.lastActiveZones = activeZones;
    this.elapsed += dt;
    this.waveTimer -= dt;
    if (this.waveTimer <= 0) {
      this.waveTimer = RARITY_WAVE_INTERVAL_S;
      this.triggerRaritySpawnWave();
    }

    // Tick dropped relics first (8s reclaimable drops from hazard stun)
    for (let i = this.droppedRelics.length - 1; i >= 0; i--) {
      const d = this.droppedRelics[i]!;
      d.ttl -= dt;
      if (d.ttl <= 0) {
        this.droppedRelics.splice(i, 1);
        continue;
      }
      if (recoverDrops && this.store.canCarryMore() && !player.isRespawning() && !player.isStunned()) {
        const pickupRadius = 1.45 + pickupRangeBonus * 0.18;
        const dx = player.position.x - d.position.x;
        const dz = player.position.z - d.position.z;
        const dy = Math.abs(player.position.y - d.position.y);
        if (dx * dx + dz * dz <= pickupRadius * pickupRadius && dy <= 1.8) {
          this.store.takeHeld(d.loot);
          this.store.notify();
          this.bus.emit('FLOATING_TEXT_REQUEST', {
            text: `RECOVERED ${d.loot.name.toUpperCase()}!`,
            color: RARITY_COLORS[d.loot.rarity],
            position: { x: d.position.x, y: d.position.y + 1.3, z: d.position.z },
            scale: 1.15,
          });
          this.droppedRelics.splice(i, 1);
        }
      }
    }

    for (const slot of this.slots) {
      if (slot.spawnBeamTimer > 0) {
        slot.spawnBeamTimer = Math.max(0, slot.spawnBeamTimer - dt);
      }
      const zKey: ZoneId = slot.zone === 1 ? 'z1' : slot.zone === 2 ? 'z2' : 'z3';
      if (activeZones && activeZones[zKey] === false) {
        continue;
      }

      if (!slot.active) {
        slot.respawnTimer -= dt;
        if (slot.respawnTimer <= 0) {
          this.spawnIntoSlot(slot, true);
        }
        continue;
      }

      if (!slot.isTutorialTarget && !slot.vault) {
        slot.despawnTimer -= dt;
        if (slot.despawnTimer <= 0) {
          this.spawnIntoSlot(slot, true);
          continue;
        }
      }

      // Check player pickup
      if (this.pickupMode === 'auto' && this.store.heldLoot === null && !player.isRespawning()) {
        const pickupRadius = 1.35 + pickupRangeBonus * 0.18;
        const dx = player.position.x - slot.position.x;
        const dz = player.position.z - slot.position.z;
        const dy = Math.abs(player.position.y - slot.position.y);
        if (dx * dx + dz * dz <= pickupRadius * pickupRadius && dy <= 1.8) {
          this.pickupSlot(slot, onZone3HighLoot);
        }
      }
    }

    this.syncVisuals(activeZones);
  }

  private spawnIntoSlot(slot: SpawnSlot, emitRareToast: boolean): void {
    const specialOddsMult = this.store.goldenHourRemaining > 0 ? 2.0 : 1.0;
    const distFromHub = Math.hypot(slot.position.x, slot.position.z - 12);
    const relic = slot.vault
      ? rollVaultRelic(slot.vault.rarities, Math.random, this.nightBoost >= 0.5 ? 2 : 1)
      : rollStreetRelic(slot.zone, distFromHub, this.nightBoost);
    const mutation = rollMutation(Math.random, specialOddsMult);
    slot.relic = relic;
    slot.mutation = mutation;
    slot.active = true;
    slot.despawnTimer = DESPAWN_BY_ZONE[slot.zone];
    slot.spawnBeamTimer = mutation !== 'normal' && emitRareToast ? 5.0 : 0;
    slot.isTutorialTarget = false;
    this.slotColorsDirty = true;

    if (emitRareToast && isLegendaryOrHigher(relic.rarity)) {
      this.bus.emit('RARE_LOOT_SPAWNED', {
        relicName: relic.name,
        rarity: relic.rarity,
        zone: slot.zone,
      });
    }
  }

  private pickupSlot(slot: SpawnSlot, onZone3HighLoot?: () => void): void {
    if (!slot.relic) return;
    const effectiveCashPerSec = getEffectiveCashPerSec(slot.relic.id, slot.mutation);
    const held: HeldLoot = {
      relicId: slot.relic.id,
      name: slot.relic.name,
      rarity: slot.relic.rarity,
      mutation: slot.mutation,
      weight: slot.relic.weight,
      effectiveCashPerSec,
      meshName: slot.relic.meshName,
      ...(slot.vault ? { vaultId: slot.vault.courseId } : {}),
    };

    this.store.recordDiscoveredRelic(held.relicId, held.mutation);
    this.store.takeHeld(held);
    this.store.notify();

    slot.active = false;
    slot.isTutorialTarget = false;
    slot.respawnTimer = slot.vault ? VAULT_RESPAWN_BY_ZONE[slot.zone] : RESPAWN_BY_ZONE[slot.zone];
    this.slotColorsDirty = true;

    const mutLabel = slot.mutation !== 'normal' ? `${MUTATIONS[slot.mutation].label.toUpperCase()} ` : '';
    const rarityColor = RARITY_COLORS[slot.relic.rarity];

    this.bus.emit('LOOT_PICKED_UP', {
      loot: held,
      zone: slot.zone,
      position: { x: slot.position.x, y: slot.position.y, z: slot.position.z },
    });
    this.bus.emit('FLOATING_TEXT_REQUEST', {
      text: `${mutLabel}${slot.relic.name.toUpperCase()}!`,
      color: rarityColor,
      position: { x: slot.position.x, y: slot.position.y + 1.4, z: slot.position.z },
      scale: isLegendaryOrHigher(slot.relic.rarity) ? 1.35 : 1.0,
    });
    this.bus.emit('PARTICLE_BURST', {
      color: new THREE.Color(rarityColor).getHex(),
      count: 12,
      position: { x: slot.position.x, y: slot.position.y + 0.5, z: slot.position.z },
    });

    if (slot.zone === 3 && isLegendaryOrHigher(slot.relic.rarity)) {
      onZone3HighLoot?.();
    }
  }

  private syncVisuals(activeZones?: Record<ZoneId, boolean>): void {
    const counts = this.countsMap;
    for (const key of this.relicInstMeshes.keys()) {
      counts.set(key, 0);
    }

    const hasAnimatedBeams = this.slots.some((s) => s.spawnBeamTimer > 0 || s.mutation === 'rainbow');
    const updateColors = this.slotColorsDirty || Boolean(activeZones) || hasAnimatedBeams;
    this.slots.forEach((slot, idx) => {
      const zKey: ZoneId = slot.zone === 1 ? 'z1' : slot.zone === 2 ? 'z2' : 'z3';
      const culled = this.overviewZone ? zKey !== this.overviewZone : activeZones?.[zKey] === false;

      if (this.standMesh && updateColors) {
        this.dummy.position.copy(slot.position);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(culled ? 0 : 1);
        this.dummy.updateMatrix();
        this.standMesh.setMatrixAt(idx, this.dummy.matrix);
        if (this.slotColorsDirty) {
          const standColor = slot.active && slot.relic ? RARITY_COLORS[slot.relic.rarity] : '#94a3b8';
          this.colorTmp.set(standColor);
          this.standMesh.setColorAt(idx, this.colorTmp);
        }
      }

      if (this.beamMesh && updateColors) {
        this.dummy.position.copy(slot.position);
        this.dummy.rotation.set(0, 0, 0);
        if (culled || !slot.active || !slot.relic) {
          this.dummy.scale.set(0, 0, 0);
          this.dummy.updateMatrix();
          this.beamMesh.setMatrixAt(idx, this.dummy.matrix);
        } else if (slot.spawnBeamTimer > 0) {
          // 5s tall beacon beam visible across the whole plaza when mutated relic spawns
          const pulse = 1.9 + Math.sin(this.elapsed * 6) * 0.25;
          this.dummy.scale.set(pulse, 3.0, pulse);
          this.dummy.updateMatrix();
          this.beamMesh.setMatrixAt(idx, this.dummy.matrix);
          if (slot.mutation === 'rainbow') {
            this.colorTmp.setHSL((this.elapsed * 0.45 + idx * 0.13) % 1, 0.9, 0.62);
          } else {
            const hex = slot.mutation !== 'normal' ? MUTATIONS[slot.mutation].color : RARITY_COLORS[slot.relic.rarity];
            this.colorTmp.set(hex);
          }
          this.beamMesh.setColorAt(idx, this.colorTmp);
        } else {
          const isSpecial = slot.mutation !== 'normal' || isLegendaryOrHigher(slot.relic.rarity);
          const nightTall = RARITY_RANK[slot.relic.rarity] >= RARITY_RANK.epic ? 1 + this.nightBoost * 0.8 : 1;
          this.dummy.scale.set(isSpecial ? 1.08 : 0.61, (isSpecial ? 0.89 : 0.36) * nightTall, isSpecial ? 1.35 : 0.85);
          this.dummy.updateMatrix();
          this.beamMesh.setMatrixAt(idx, this.dummy.matrix);
          if (this.slotColorsDirty || slot.mutation === 'rainbow') {
            if (slot.mutation === 'rainbow') {
              this.colorTmp.setHSL((this.elapsed * 0.35 + idx * 0.13) % 1, 0.9, 0.62);
            } else {
              const hex = slot.mutation !== 'normal' ? MUTATIONS[slot.mutation].color : RARITY_COLORS[slot.relic.rarity];
              this.colorTmp.set(hex);
            }
            this.beamMesh.setColorAt(idx, this.colorTmp);
          }
        }
      }

      if (!culled && slot.active && slot.relic) {
        const inst = this.relicInstMeshes.get(slot.relic.meshName);
        if (inst) {
          const c = counts.get(slot.relic.meshName) ?? 0;
          const bob = Math.sin(this.elapsed * 2.5 + slot.position.x) * 0.14;
          const scaleBoost = slot.isTutorialTarget ? 2.1 : slot.mutation === 'normal' ? 1.0 : 1.18;
          this.dummy.position.set(slot.position.x, slot.position.y + (slot.isTutorialTarget ? 1.04 : 0.35) + bob, slot.position.z);
          this.dummy.rotation.set(0, this.elapsed * 1.8 + idx * 0.6, 0);
          this.dummy.scale.setScalar(scaleBoost);
          this.dummy.updateMatrix();
          inst.setMatrixAt(c, this.dummy.matrix);
          if (slot.mutation === 'rainbow') {
            this.colorTmp.setHSL((this.elapsed * 0.5 + idx * 0.15) % 1, 0.85, 0.68);
          } else if (slot.mutation === 'golden') {
            this.colorTmp.setHex(0xffd740);
          } else if (slot.mutation === 'diamond') {
            this.colorTmp.setHex(0x8be9fd);
          } else {
            this.colorTmp.setHex(0xffffff);
          }
          inst.setColorAt(c, this.colorTmp);
          counts.set(slot.relic.meshName, c + 1);
        }
      }
    });

    if (this.dropRingMesh) {
      let dropIdx = 0;
      for (let i = 0; i < this.droppedRelics.length && i < 8; i++) {
        const d = this.droppedRelics[i]!;
        const urgentBlink = d.ttl < 2.2 ? (Math.sin(this.elapsed * 14) > 0 ? 1.15 : 0.72) : 1.0;
        const ringScale = (0.95 + Math.sin(this.elapsed * 6) * 0.15) * urgentBlink;
        this.dummy.position.set(d.position.x, Math.max(0.05, d.position.y - 0.1), d.position.z);
        this.dummy.rotation.set(0, this.elapsed * 2.5, 0);
        this.dummy.scale.setScalar(ringScale);
        this.dummy.updateMatrix();
        this.dropRingMesh.setMatrixAt(dropIdx, this.dummy.matrix);
        this.colorTmp.set(RARITY_COLORS[d.loot.rarity]);
        this.dropRingMesh.setColorAt(dropIdx, this.colorTmp);
        dropIdx += 1;

        const inst = this.relicInstMeshes.get(d.loot.meshName);
        if (inst) {
          const c = counts.get(d.loot.meshName) ?? 0;
          const bob = Math.sin(this.elapsed * 4.5 + i) * 0.16;
          this.dummy.position.set(d.position.x, d.position.y + 0.45 + bob, d.position.z);
          this.dummy.rotation.set(0, this.elapsed * 2.6, 0);
          this.dummy.scale.setScalar(1.12);
          this.dummy.updateMatrix();
          inst.setMatrixAt(c, this.dummy.matrix);
          counts.set(d.loot.meshName, c + 1);
        }
      }
      this.dropRingMesh.count = dropIdx;
      this.dropRingMesh.visible = dropIdx > 0;
      if (dropIdx > 0) {
        this.dropRingMesh.instanceMatrix.needsUpdate = true;
        if (this.dropRingMesh.instanceColor) this.dropRingMesh.instanceColor.needsUpdate = true;
      }
    }

    for (const [key, inst] of this.relicInstMeshes.entries()) {
      const c = counts.get(key) ?? 0;
      inst.count = c;
      inst.visible = c > 0;
      if (c > 0) {
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      }
    }

    if (updateColors) {
      if (this.standMesh) {
        this.standMesh.instanceMatrix.needsUpdate = true;
        if (this.standMesh.instanceColor) this.standMesh.instanceColor.needsUpdate = true;
      }
      if (this.beamMesh) {
        this.beamMesh.instanceMatrix.needsUpdate = true;
        if (this.beamMesh.instanceColor) this.beamMesh.instanceColor.needsUpdate = true;
      }
      this.slotColorsDirty = false;
    }
  }
}
