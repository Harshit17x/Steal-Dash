/**
 * Claude-track entry point (see CLAUDE_TRACK_PLAN.md).
 *
 * One call from main.ts installs physics props, shatter/confetti FX, bird
 * flocks, gamepad, haptics and the F3 debug overlay. It only *reads* game
 * state and listens to EventBus, and updates via scene.onBeforeRender, so
 * GameEngine and gameplay systems stay untouched.
 */
import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { AABB } from '../core/Physics';
import { RigidWorld, type Pusher } from './physics/RigidWorld';
import { findFreeFloorSpots, findFloors, type AvoidPoint } from './props/placement';
import { PhysicsProps } from './props/PhysicsProps';
import { RelicToss } from './props/RelicToss';
import { ShatterFX } from './fx/ShatterFX';
import { ConfettiFX } from './fx/ConfettiFX';
import { BirdFlock } from './ambient/BirdFlock';
import { GamepadInput, type VirtualInputTarget } from './input/GamepadInput';
import { Haptics } from './feedback/Haptics';
import { PhysicsDebugOverlay } from './debug/PhysicsDebugOverlay';
import { NavGrid } from './guide/NavGrid';
import { GuideArrows, type GuideTarget, type RouteOverride } from './guide/GuideArrows';
import { GuideDirector } from './guide/GuideDirector';
import { GuardSystem, type Guard, type GuardPlayerView, type GuardSlot } from './guards/GuardSystem';
import { GuardVisuals } from './guards/GuardVisuals';
import { DayNightCycle, type CyclePhase } from './cycle/DayNightCycle';
import { RivalPlanner, type RivalSlot } from './bots/RivalPlanner';
import { CarryStackVisual } from './carry/CarryStack';
import { forceSinglePassTransparent } from './perf/SinglePass';
import { LodProxy } from './perf/LodProxy';
import type { HeldLoot } from '../core/EventBus';

/** C1 relic guards wiring (all optional; omit `guards` to disable). */
export interface GuardDeps {
  /** Relic slot positions; guard posts are clustered from these. */
  slots: GuardSlot[];
  /** Parts from guards.glb (LevelLoader.guardParts). Box stand-ins if missing. */
  parts?: Map<string, THREE.Mesh>;
  material: THREE.Material;
  getPlayerView: () => GuardPlayerView;
  /** False during title screen / tutorial. */
  isEnabled: () => boolean;
  getDecoy?: () => { x: number; y: number; z: number } | null;
  /** A guard tagged the player (game applies stun + relic drop). */
  onCatch: (guard: Guard) => void;
  reduceFlashing?: () => boolean;
}

export interface AdvancedDeps {
  scene: THREE.Scene;
  bus: EventBus;
  input: VirtualInputTarget;
  /** Live collider list (crumble tiles toggle `enabled`). */
  colliders: readonly AABB[];
  /** Points props must not spawn on (pads, loot spawns, hazards …). */
  avoid: AvoidPoint[];
  isPaused: () => boolean;
  /** true when shadows/high quality are on. */
  highQuality: boolean;
  getPlayer: () => { position: THREE.Vector3; velocity: THREE.Vector3 };
  getBotPositions?: () => readonly THREE.Vector3[];
  /** Current objective for the ground guide arrows (null hides them). Polled ~4×/s. */
  getGuideTarget?: () => GuideTarget | null;
  /** Invalidate the cached destination immediately when the tracked job or cargo changes. */
  guideKey?: () => unknown;
  persistPlayTime?: boolean;
  /** Hazard circles the guide path should avoid. */
  guideAvoid?: AvoidPoint[];
  /** V4 D6: traversal links (parkour courses) layered over the NavGrid. */
  guideRoute?: RouteOverride;
  /** V4 D6: locator key held (hold R). */
  getLocatorHeld?: () => boolean;
  /** V4 D6: arrows default off after the tutorial (on demand / idle / chased only). */
  isGuideRetired?: () => boolean;
  guards?: GuardDeps;
  /** V4 D4: Heat multiplier on guard alertness (Drone Patrol mutator). */
  getHeatAlertness?: () => number;
  /** C3: receives the smooth night factor (0 day … 1 night) every frame it changes. */
  onNightFactor?: (f: number) => void;
  /** C5: draw the relics carried under the held one. */
  carry?: {
    getStack: () => readonly HeldLoot[];
    getGeometry: (meshName: string) => THREE.BufferGeometry | undefined;
    material: THREE.Material;
    getYaw: () => number;
    /** Respawning / title screen. */
    isHidden: () => boolean;
  };
  /** C7: multi-part characters to swap for a merged 1-draw proxy when far from the camera. */
  lod?: { root: THREE.Object3D; material: THREE.Material; farDist?: number }[];
  /** C2: relic slots rival bots may target (live view). Omit to keep waypoint bots. */
  getRivalSlots?: () => readonly RivalSlot[];
  /** C8: safe points for the chased route (home plot, hub). */
  getSafePoints?: () => readonly { x: number; y: number; z: number }[];
  /** C8: a non-guard chaser (the Warden), or null. */
  getExtraChaser?: () => { x: number; z: number } | null;
  /** C3: hold the clock (title screen, tutorial). */
  cyclePaused?: () => boolean;
}

export interface AdvancedHandle {
  world: RigidWorld;
  /** Root group of everything this layer adds (debug/inspection). */
  root: THREE.Group;
  kick: (x: number, y: number, z: number, radius?: number, strength?: number) => void;
  confetti: (x: number, y: number, z: number) => void;
  shatter: (x: number, y: number, z: number) => void;
  gamepadConnected: () => boolean;
  /** Throw a dropped relic physically; drives `target` (DroppedRelic.position). */
  tossRelic: (opts: {
    target: THREE.Vector3;
    isAlive: () => boolean;
    geometry: THREE.BufferGeometry | undefined;
    material: THREE.Material;
    dirX: number;
    dirZ: number;
    ttl: number;
    from: { x: number; y: number; z: number };
  }) => void;
  guide: GuideArrows;
  /** C8 policy (chased mode, expert retire). */
  guideDirector: GuideDirector;
  nav: NavGrid;
  /** C1 relic guards (null when not configured). */
  guards: GuardSystem | null;
  /** C2 rival-thief planner (pass to LobbyBotManager.setPlanner), or null. */
  rivals: RivalPlanner | null;
  /** C3 day/night clock. */
  cycle: DayNightCycle;
  /** For the HUD night chip (A6). */
  getCycle: () => { phase: CyclePhase; remaining: number };
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

const MAX_BOT_PUSHERS = 8;

export function installAdvancedFeatures(deps: AdvancedDeps): AdvancedHandle {
  const { scene, bus } = deps;
  const root = new THREE.Group();
  root.name = 'advanced_root';
  scene.add(root);

  const world = new RigidWorld(120);
  world.setColliders(deps.colliders);
  const floors = findFloors(deps.colliders);
  world.killY = (floors.length ? Math.min(...floors.map((f) => f.minY)) : 0) - 25;

  // --- Props -------------------------------------------------------------
  const counts = deps.highQuality ? { balls: 8, crates: 14, cones: 12 } : { balls: 5, crates: 8, cones: 8 };
  const spots = findFreeFloorSpots(deps.colliders, deps.avoid, {
    count: counts.balls + counts.crates + counts.cones,
    seed: 20261205,
  });
  const props = new PhysicsProps(world, spots, counts, deps.highQuality);
  root.add(props.group);
  const relicToss = new RelicToss(world);
  root.add(relicToss.group);

  // --- FX ----------------------------------------------------------------
  const shatter = new ShatterFX(world);
  const confetti = new ConfettiFX();
  root.add(shatter.mesh, confetti.mesh);

  // --- Birds -------------------------------------------------------------
  const bounds = new THREE.Box3();
  for (const f of floors) {
    bounds.expandByPoint(new THREE.Vector3(f.minX, f.maxY, f.minZ));
    bounds.expandByPoint(new THREE.Vector3(f.maxX, f.maxY, f.maxZ));
  }
  const center = bounds.isEmpty() ? new THREE.Vector3(0, 0, 0) : bounds.getCenter(new THREE.Vector3());
  const size = bounds.isEmpty() ? new THREE.Vector3(60, 0, 100) : bounds.getSize(new THREE.Vector3());
  // One flock = one draw call.
  const flocks: BirdFlock[] = [
    new BirdFlock(new THREE.Vector3(center.x, center.y + 26, center.z), Math.max(18, Math.min(size.x, size.z) * 0.45), deps.highQuality ? 18 : 10),
  ];
  flocks.forEach((f) => root.add(f.mesh));

  // --- Guide arrows ------------------------------------------------------
  const nav = new NavGrid(deps.colliders, { avoid: deps.guideAvoid });
  const guide = new GuideArrows(nav);
  guide.routeOverride = deps.guideRoute ?? null;
  // Sandboxed game portals can block storage even when the SDK is available.
  const preference = (key:string) => {
    try { return localStorage.getItem(key); } catch { return null; }
  };
  guide.enabled = preference('sd_guide') !== '0';
  root.add(guide.group);
  let guideTarget: GuideTarget | null = null;
  let guidePoll = 0;
  let lastGuideKey: unknown;
  const director = new GuideDirector(deps.persistPlayTime === false ? 0 : Number(preference('sd_playtime') ?? 0) || 0, (x, y, z) => new THREE.Vector3(x, y, z));
  let playtimeSave = 10;

  // --- Relic guards (C1) -------------------------------------------------
  const gd = deps.guards;
  const guards = gd ? new GuardSystem(nav, gd.slots, { bus, onCatch: gd.onCatch }) : null;
  const guardVisuals = guards && gd ? new GuardVisuals(guards, gd.parts, gd.material) : null;
  if (guardVisuals) root.add(guardVisuals.group);
  const guardPushers: Pusher[] = (guards?.guards ?? []).map((g) => ({
    x: g.x, y: g.y, z: g.z, vx: 0, vy: 0, vz: 0, radius: g.kind === 'dog' ? 0.38 : 0.45, height: g.kind === 'dog' ? 1.0 : 2.0,
  }));

  // --- Rival thieves (C2) -------------------------------------------------
  const guardCircles = (guards?.guards ?? []).map((g) => ({ x: g.postX, z: g.postZ, r: g.tier.leash }));
  const rivals = deps.getRivalSlots ? new RivalPlanner(nav, { getSlots: deps.getRivalSlots, getGuards: () => guardCircles }) : null;

  // --- Multi-carry stack (C5) ---------------------------------------------
  const carryVis = deps.carry ? new CarryStackVisual(deps.carry.getGeometry, deps.carry.material) : null;
  if (carryVis) root.add(carryVis.group);

  // --- Day/night (C3) ----------------------------------------------------
  const cycle = new DayNightCycle(bus);
  let lastNight = -1;

  // --- Draw-call diet (C7): single-pass transparent DoubleSide, re-swept for late-spawned meshes.
  let passSweep = 0;
  const lods = (deps.lod ?? []).map((l) => new LodProxy(l.root, l.material, l.farDist));
  lods.forEach((l) => root.add(l.mesh));
  const camPos = new THREE.Vector3();

  // --- Input & feedback --------------------------------------------------
  const badge = makeBadge();
  const gamepad = new GamepadInput(deps.input, () => badge('🎮 Controller connected'));
  const haptics = new Haptics(bus, (ms, s, w) => gamepad.rumble(ms, s, w));
  const debug = PhysicsDebugOverlay.isAllowed() ? new PhysicsDebugOverlay(scene, () => deps.colliders, world) : null;

  // --- Event wiring ------------------------------------------------------
  const unsubs = [
    bus.on('LOOT_PICKED_UP', ({ loot, position }) => {
      const boost = loot.rarity === 'mythic' ? 1.8 : loot.rarity === 'legendary' ? 1.5 : loot.rarity === 'epic' ? 1.25 : 1;
      shatter.burst(position.x, position.y, position.z, 14, Math.round(8 * boost), boost);
      world.explode(position.x, position.y, position.z, 4, 3);
    }),
    bus.on('LOOT_PLACED', ({ position, isFirstMythic }) => {
      if (isFirstMythic) confetti.burst(position.x, position.y, position.z, 90, 1.2);
    }),
    bus.on('PAD_PURCHASED', ({ position }) => {
      confetti.burst(position.x, position.y, position.z, 55, 1);
      world.explode(position.x, position.y, position.z, 3.5, 3);
    }),
    bus.on('REBIRTH_TRIGGERED', () => {
      const p = deps.getPlayer().position;
      confetti.burst(p.x, p.y, p.z, 160, 1.4);
    }),
    bus.on('PLAYER_CAUGHT', () => {
      const p = deps.getPlayer().position;
      world.explode(p.x, p.y, p.z, 3, 4);
    }),
  ];

  // --- Pushers (player + bots) -------------------------------------------
  const playerPusher: Pusher = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, radius: 0.42, height: 1.8 };
  world.pushers.push(playerPusher);
  const botPushers: Pusher[] = [];
  const botPrev: THREE.Vector3[] = [];
  world.pushers.push(...guardPushers);

  // --- Frame update via scene.onBeforeRender -----------------------------
  let last = performance.now();
  const prevHook = scene.onBeforeRender;
  scene.onBeforeRender = function (this: THREE.Scene, ...args: Parameters<THREE.Scene['onBeforeRender']>) {
    prevHook.apply(this, args);
    const now = performance.now();
    const rawDt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // Guard against multiple renders per frame (e.g. shader pre-compile).
    if (rawDt <= 0) return;

    passSweep -= rawDt;
    if (passSweep <= 0) {
      passSweep = 3;
      forceSinglePassTransparent(scene);
    }
    const cam = args[2] as THREE.Camera | undefined;
    if (cam && lods.length) {
      cam.getWorldPosition(camPos);
      for (const l of lods) l.update(camPos);
    }
    gamepad.update(rawDt);
    debug?.update(rawDt);
    const dt = deps.isPaused() ? 0 : rawDt;
    if (dt === 0) return;

    const pl = deps.getPlayer();
    playerPusher.x = pl.position.x;
    playerPusher.y = pl.position.y;
    playerPusher.z = pl.position.z;
    playerPusher.vx = pl.velocity.x;
    playerPusher.vy = pl.velocity.y;
    playerPusher.vz = pl.velocity.z;

    const bots = deps.getBotPositions?.() ?? [];
    const n = Math.min(bots.length, MAX_BOT_PUSHERS);
    while (botPushers.length < n) {
      const bp: Pusher = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, radius: 0.4, height: 1.9 };
      botPushers.push(bp);
      world.pushers.push(bp);
      botPrev.push(new THREE.Vector3());
    }
    for (let i = 0; i < botPushers.length; i++) {
      const bp = botPushers[i]!;
      const pos = bots[i];
      if (!pos) {
        bp.y = -1e6; // park far away
        continue;
      }
      const prev = botPrev[i]!;
      if (prev.lengthSq() > 0) {
        bp.vx = (pos.x - prev.x) / dt;
        bp.vy = 0;
        bp.vz = (pos.z - prev.z) / dt;
      }
      prev.copy(pos);
      bp.x = pos.x;
      bp.y = pos.y;
      bp.z = pos.z;
    }

    if (!(deps.cyclePaused?.() ?? false)) cycle.update(dt);
    const nf = cycle.nightFactor;
    if (Math.abs(nf - lastNight) > 1e-4) {
      lastNight = nf;
      deps.onNightFactor?.(nf);
    }
    if (guards && gd) {
      guards.alertness = (1 + 0.2 * nf) * (deps.getHeatAlertness?.() ?? 1);
      guards.update(dt, { player: gd.getPlayerView(), enabled: gd.isEnabled(), decoy: gd.getDecoy?.() ?? null });
      guards.guards.forEach((g, i) => {
        const gp = guardPushers[i]!;
        gp.x = g.x; gp.y = g.y; gp.z = g.z; gp.vx = g.vx; gp.vz = g.vz;
      });
      guardVisuals?.update(dt, pl.position, gd.reduceFlashing?.() ?? false);
    }
    if (carryVis && deps.carry) {
      carryVis.update(dt, deps.carry.getStack(), pl.position, pl.velocity, deps.carry.getYaw(), deps.carry.isHidden());
    }
    world.update(dt);
    props.update(dt);
    relicToss.update(dt);
    guidePoll -= dt;
    const key = deps.guideKey?.();
    if (guidePoll <= 0 || key !== lastGuideKey) {
      lastGuideKey = key;
      guidePoll = 0.25;
      guideTarget = deps.getGuideTarget?.() ?? null;
    }
    let chaser: { x: number; z: number } | null = deps.getExtraChaser?.() ?? null;
    if (!chaser && guards) {
      let bd = Infinity;
      for (const g of guards.guards) {
        if (g.state !== 'chase') continue;
        const d = Math.hypot(g.x - pl.position.x, g.z - pl.position.z);
        if (d < bd) { bd = d; chaser = g; }
      }
    }
    const directed = director.update({
      dt,
      player: pl.position,
      moving: Math.hypot(pl.velocity.x, pl.velocity.z) > 0.6,
      base: guideTarget,
      chaser: guideTarget ? chaser : null,
      safe: deps.getSafePoints?.() ?? [],
      locator: deps.getLocatorHeld?.() ?? false,
      retireAfterTutorial: deps.isGuideRetired?.() ?? false,
    });
    guide.alpha = director.alpha;
    guide.update(dt, pl.position, directed);
    playtimeSave -= dt;
    if (deps.persistPlayTime !== false && playtimeSave <= 0) {
      playtimeSave = 10;
      try {
        localStorage.setItem('sd_playtime', String(Math.round(director.playTime)));
      } catch {
        // storage full / blocked: ignore
      }
    }
    shatter.update(dt);
    confetti.update(dt);
    for (const f of flocks) f.update(dt);
  };

  const handle: AdvancedHandle = {
    world,
    root,
    kick: (x, y, z, radius = 4, strength = 5) => world.explode(x, y, z, radius, strength),
    confetti: (x, y, z) => confetti.burst(x, y, z, 80, 1.2),
    shatter: (x, y, z) => shatter.burst(x, y, z),
    gamepadConnected: () => gamepad.connected,
    tossRelic: (o) => relicToss.toss(o.target, o.isAlive, o.geometry, o.material, o.dirX, o.dirZ, o.ttl, o.from),
    guide,
    guideDirector: director,
    nav,
    guards,
    rivals,
    cycle,
    getCycle: () => cycle.getCycle(),
    setVisible: (visible) => {
      root.visible = visible;
    },
    dispose: () => {
      unsubs.forEach((u) => u());
      haptics.dispose();
      debug?.dispose();
      props.dispose();
      relicToss.dispose();
      guide.dispose();
      guards?.dispose();
      guardVisuals?.dispose();
      carryVis?.dispose();
      lods.forEach((l) => l.dispose());
      scene.onBeforeRender = prevHook;
      scene.remove(root);
    },
  };
  return handle;
}

function makeBadge(): (text: string) => void {
  let el: HTMLDivElement | null = null;
  let timer = 0;
  return (text: string) => {
    if (!el) {
      el = document.createElement('div');
      el.style.cssText =
        'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:60;padding:10px 18px;' +
        'border-radius:14px;background:#fff;color:#1d2433;border:3px solid #1d2433;box-shadow:0 5px 0 #1d2433;' +
        'font:700 16px/1 "Fredoka","Lilita One",system-ui,sans-serif;pointer-events:none;transition:opacity .3s;opacity:0';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.style.opacity = '1';
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (el) el.style.opacity = '0';
    }, 2500);
  };
}
