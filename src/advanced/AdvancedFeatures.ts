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

    world.update(dt);
    props.update(dt);
    relicToss.update(dt);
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
    setVisible: (visible) => {
      root.visible = visible;
    },
    dispose: () => {
      unsubs.forEach((u) => u());
      haptics.dispose();
      debug?.dispose();
      props.dispose();
      relicToss.dispose();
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
