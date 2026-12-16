import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { NavGrid } from '../src/advanced/guide/NavGrid';
import { IslandRun } from '../src/dev/IslandRun';
import { GameStore } from '../src/state/GameStore';
import { EventBus } from '../src/core/EventBus';
import { GameEngine } from '../src/core/GameEngine';
import { resolveCapsuleAABBs } from '../src/core/Physics';
import { InputManager } from '../src/core/InputManager';
import { Interactions } from '../src/advanced/interact/Interactions';
import { PlayerController } from '../src/entities/PlayerController';
import { sunKeyHunt } from '../src/world/SunKeyHunt';
import { RivalPlanner } from '../src/advanced/bots/RivalPlanner';
import { GuardSystem } from '../src/advanced/guards/GuardSystem';
import { buildSecurityDef } from '../src/advanced/security/SecurityDirector';
import { WardenAI } from '../src/entities/WardenAI';
import { showcaseCollider } from '../src/world/VaultShowcase';
import { BOSS_GATE, CACHE_SITES, CREW_SAFE, DROP, HeistBoard, jobs } from '../src/systems/HeistBoard';
import { heistSites } from '../src/world/HeistSites';
import { TycoonSystem } from '../src/systems/TycoonSystem';
import { RELICS } from '../src/data/lootConfig';
import { SUN_KEYS } from '../src/data/sunKeys';
import { LobbyBotManager } from '../src/entities/LobbyBotManager';
import { LOBBY_BOT_PROFILES } from '../src/data/botConfig';
import { COURSES } from '../src/data/courseConfig';
import { HOUSE_TOWER } from '../src/data/layoutV4';
import { HazardManager } from '../src/world/HazardManager';
import { LevelLoader } from '../src/world/LevelLoader';
import { buildIslands } from '../src/world/islands/Islands';
import { TUNNELS } from '../src/world/islands/HeistRoutes';
import { HOMES } from '../src/world/islands/Residences';

// Use the arena's actual anchor and collider bounds without starting Draco workers.
function loadArena() {
  const bytes = readFileSync('public/assets/models/arena.glb');
  const size = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + size)));
  const scene = new THREE.Group();
  for (const node of json.nodes) {
    let anchor = new THREE.Object3D();
    if (node.mesh !== undefined) {
      const attr = json.meshes[node.mesh].primitives[0].attributes.POSITION;
      const { min, max } = json.accessors[attr];
      const size = new THREE.Vector3().fromArray(max).sub(new THREE.Vector3().fromArray(min));
      const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
      geo.translate(min[0] + size.x / 2, min[1] + size.y / 2, min[2] + size.z / 2);
      anchor = new THREE.Mesh(geo);
    }
    anchor.name = node.name;
    anchor.userData = node.extras ?? {};
    if (node.translation) anchor.position.fromArray(node.translation);
    scene.add(anchor);
  }
  const loader = new LevelLoader();
  const level = loader['parseArena']({ scene } as GLTF, new THREE.MeshStandardMaterial());
  loader.dispose();
  return level;
}

describe('island layout', () => {
  const level = loadArena();
  const { plaza, swingPendulum, setOverview } = buildIslands(level);
  const { x: sx, z: sz } = level.playerSpawn;
  const nav = new NavGrid(level.staticColliders);
  const reachable = (x: number, z: number) => {
    const label = 'walk from spawn to ' + [x, z].join(', ');
    expect(nav.heightAt(x, z), label).toBeCloseTo(0);
    expect(nav.findPath(sx, 0, sz, x, 0, z).reached, label).toBe(true);
  };

  it('gives each of the seven rivals a different accessible base around the player yard', () => {
    expect(HOMES).toHaveLength(8);
    expect(level.rivalBases.size).toBe(7);
    expect(LOBBY_BOT_PROFILES.map(p => p.rivalBaseId).sort()).toEqual([...level.rivalBases.keys()].sort());
    for (const { id, position } of level.rivalBases.values()) {
      expect(level.arenaGroup.getObjectByName(id)).toBeDefined();
      reachable(position.x, position.z);
    }
    expect(level.pedestals.length).toBeGreaterThan(0);
    for (const { position } of level.pedestals) reachable(position.x, position.z);
    reachable(HOUSE_TOWER.terminal.x, HOUSE_TOWER.terminal.z);
    for (const x of [-40, 0, 50]) reachable(x, 61);
  });

  it('sends the bank patrol to an alarm even when the thief has no loot',()=>{
    let tagged=false;
    const guards=new GuardSystem(nav,[
      ...level.spawnsZ1.map(({x,y,z})=>({zone:1 as const,x,y,z})),
      ...COURSES.filter(c=>c.zone===1).map(buildSecurityDef).map(d=>({zone:d.zone,x:d.outlet.x,y:0,z:d.outlet.z})),
    ],{onCatch:()=>{tagged=true;}});
    const g=guards.guards[0]!;
    const ctx = {enabled:true,player:{...CREW_SAFE,y:0,carrying:false,catchable:true,hidden:false,topSpeed:6,alarmZone:1 as const}};
    for(let i=0;i<7*60 && !tagged;i++) guards.update(1/60,ctx);
    expect(tagged,'patrol stopped at '+[g.x,g.z]+' from '+[g.postX,g.postZ]).toBe(true);
    guards.dispose();
  });

  it('keeps all event stops and the display within reach on foot',()=>{
    const grid = new NavGrid([...level.staticColliders,showcaseCollider]);
    for (const [x,z] of [[5.5,45.4],[-69,17],[-83,9],[-91,29],[4,62],[-33,26],
      ...Array.from({length:8},(_,i)=>[7.5*Math.sin(i*Math.PI/4),12+7.5*Math.cos(i*Math.PI/4)])]) {
      expect(grid.findPath(sx,0,sz,x!,0,z!).reached, 'target '+x+','+z).toBe(true);
      expect(grid.heightAt(x!,z!), 'terrain '+x+','+z).toBeCloseTo(0);
    }
  });

  it.each([false,true])('can take the Crown on foot without any upgrades (touch=%s)',touch=>{
    const bus = new EventBus(), store = new GameStore(bus), input = new InputManager();
    if (touch) input.markTouchActive();
    for (const key of SUN_KEYS) store.collectSunKey(key.id);
    const board = new HeistBoard(store,()=>{});
    const player = new PlayerController(store,bus);
    const material = new THREE.MeshStandardMaterial();
    const start = new THREE.Vector3(BOSS_GATE.x,.05,BOSS_GATE.z);
    player.initVisuals(new Map(),new Map(),material,start);
    const warden = new WardenAI(store,bus);
    warden.init(new Map(),level.wardenWaypoints,material);
    warden.setNavigation(nav);
    const interactions = new Interactions();
    const p=player.position;
    const visuals = heistSites(new THREE.Group(),board,interactions,p,()=>true,()=>{},
      {alert:()=>warden.triggerExternalAlert(),warden:warden.position});
    const run = new IslandRun(nav,input);
    const dt=1/60;
    board.route='boss';
    for (let tick=0;tick<60*48 && !board.carrying;tick++) {
      const goal=board.target!;
      const snap=input.poll();
      run.tick(dt,snap,p,0,store.state,{target:{...goal,y:0},step:board.bossActive?'seal':'boss'});
      board.tick(dt,p,warden.position);
      player.update(dt,snap,0,level.staticColliders);
      warden.wanted=board.wanted;
      warden.sealPhase=board.seal;
      warden.resting=board.recovery>0 || !!board.pulse;
      if (warden.update(dt,player,level.safeZone,null,false,level.zoneBounds.z3)) {
        if (!board.bossActive) break;
        board.contact();
      }
      visuals(tick*dt);
      interactions.update(dt,{x:p.x,y:p.y,z:p.z,yaw:player.getYaw(),held:!!snap.interactHeld,
        pressed:snap.interactPressed,blocked:!player.isGrounded()});
    }
    expect(board.item,'stopped at '+p.toArray()+' seal '+board.seal).toBe('Crown');
  });

  it('leaves the spawn-to-bank sprint clear and every shop accessible', () => {
    expect(level.hubInteractables).toHaveLength(9);
    for (const { position } of level.hubInteractables) reachable(position.x, position.z);
    const bar = level.spawnsZ1[0]!;
    expect(bar.z).toBe(sz);
    for (let x = sx; x >= bar.x; x--) {
      for (const offset of [-3, 0, 3]) expect(nav.heightAt(x, sz + offset)).toBe(0);
    }
  });

  it('keeps the daily stashes and both ends of the ruby run reachable outside the vaults', () => {
    for (const {x,z,name} of [...CACHE_SITES, CREW_SAFE, DROP]) {
      reachable(x,z);
      for (const {shell} of COURSES) {
        expect(x > shell.minX && x < shell.maxX && z > shell.minZ && z < shell.maxZ, name).toBe(false);
      }
    }
  });

  it.each(['keyboard','touch'])('walks to and opens every rotating chest, then brings a ruby home with %s',mode=>{
    const bus = new EventBus();
    const store = new GameStore(bus);
    for (const {id} of SUN_KEYS) store.collectSunKey(id);
    const player = new PlayerController(store,bus);
    player.initVisuals(new Map(),new Map(),new THREE.MeshStandardMaterial(),level.playerSpawn);
    const input = new InputManager();
    if (mode==='touch') input.markTouchActive();
    const interactions = new Interactions();
    let now = Date.UTC(2026,11,16);
    const board = new HeistBoard(store,()=>{},()=>now);
    const visuals = heistSites(new THREE.Group(),board,interactions,player.position,()=>true,()=>board.takeRuby());
    const run = new IslandRun(nav,input);
    const p = player.position;
    const yaw = level.playerSpawnYaw;
    const dt = 1/60;
    const travel = () => {
      const goal = board.target!;
      for(let tick=0;tick<60/dt && board.target===goal;tick++) {
        visuals(tick*dt);
        const snap = input.poll();
        run.tick(dt,snap,p,yaw,store.state,{target:{...goal,y:0},step:board.carrying?'drop':board.route!});
        player.update(dt,snap,yaw,level.staticColliders);
        interactions.update(dt,{ x:p.x, y:p.y, z:p.z, yaw:player.getYaw(), held:!!snap.interactHeld,
          pressed:snap.interactPressed, blocked:!player.isGrounded() });
      }
      expect(board.target,'stuck on route to '+goal.name+' at '+p.toArray()).not.toBe(goal);
    };
    for (let day=0;day<3;day++) {
      board.refresh();
      board.route='cache';
      travel();
      travel();
      expect(board.sites).toEqual([]);
      now+=86400000;
    }
    board.route='crew';
    travel();
    expect(board.carrying).toBe(true);
    travel();
    expect(board.carrying).toBe(false);
    expect(board.state.escapes).toBe(1);
  });

  it('credits physical home placement, then permits only spare donations for a full vault', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const board = new HeistBoard(store,()=>{});
    for (const {id} of SUN_KEYS) store.collectSunKey(id);
    const tycoon = new TycoonSystem(store,bus);
    const player = new PlayerController(store,bus);
    const starter = level.pedestals.find(p=>p.slotIndex===0)!;
    tycoon.init(new Map(),new Map(),[starter],new Map(),new THREE.MeshStandardMaterial());
    player.position.copy(starter.position);
    bus.on('LOOT_PLACED',()=>board.deposit());
    const bar = RELICS[0]!;
    const loot = {...bar, relicId:bar.id, mutation:'normal' as const, effectiveCashPerSec:bar.baseCashPerSec};
    store.takeHeld(loot);
    expect(board.takeRuby()).toBe(false);
    board.donate();
    expect(store.heldLoot).toBe(loot);
    tycoon.update(1/60,player);
    expect(store.heldLoot).toBeNull();
    expect(board.state.deposits).toBe(1);
    const before = store.state.coins;
    for (let i=1; i<jobs(board.state.week)[0].goal; i++) {
      store.takeHeld(loot);
      expect(board.target).toBe(DROP);
      board.donate();
      expect(store.heldLoot).toBeNull();
    }
    expect(store.state.coins-before).toBe(80);
    expect(store.state.pedestals[0]?.relicId).toBe(loot.relicId);
  });

  it('keeps a third-person view along the Laser Hall bridge approach', () => {
    const engine = Object.assign(Object.create(GameEngine.prototype), {
      camYaw:level.playerSpawnYaw, camPitch:0.5, camDistance:12, parkourBlend:0,
      camTarget:new THREE.Vector3(), camLookSmooth:new THREE.Vector3(), camLookAheadTarget:new THREE.Vector3(),
      camLookAheadSmooth:new THREE.Vector3(), lookPosTmp:new THREE.Vector3(), camera:new THREE.PerspectiveCamera(),
      skyDome:new THREE.Object3D(), baseFov:60, fovOffset:0,
    });
    const hazards = new HazardManager(new GameStore());
    const movers = hazards.init(level.hazards.filter(h => h.kind === 'platform'), [], new THREE.MeshStandardMaterial());
    expect(movers).toHaveLength(2);
    engine.setStaticColliders([...level.staticColliders, ...movers]);
    const landing = resolveCapsuleAABBs({x:-56, y:2.99, z:-38, height:1.8, radius:0.45},
      -1, level.staticColliders, undefined, {prevY:3.01});
    expect(landing.grounded).toBe(true);
    expect(landing.y).toBeCloseTo(3);
    expect(nav.heightAt(-56, -38)).toBeCloseTo(0); // Street route underneath
    let min = Infinity;
    for (let i = 0; i < 180; i++) {
      const x = -66 + 0.14*i;
      engine.setCameraTarget(x,0,-39.9,i===0,7.2,0);
      engine.updateCameraTransform(1/60);
      const distance = engine.getCameraFollowDistance();
      min = Math.min(min, distance);
    }
    expect(min).toBeGreaterThan(2.45);
  });

  it('leaves a walking route to all four Sun Keys', () => {
    for (const key of SUN_KEYS) reachable(key.x, key.z);
  });

  it.each(['keyboard', 'touch'])('walks all four islands and holds to collect the keys with %s controls', mode => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const player = new PlayerController(store, bus);
    player.initVisuals(new Map(), new Map(), new THREE.MeshStandardMaterial(), level.playerSpawn);
    const input = new InputManager();
    if (mode === 'touch') input.markTouchActive();
    const interactions = new Interactions();
    const received: string[] = [];
    sunKeyHunt(store, interactions, new THREE.Group(), name => received.push(name));
    const run = new IslandRun(nav, input);
    const dt = 1 / 60;
    for (let tick = 0; tick < 120 / dt && store.state.sunKeys.length < 4; tick++) {
      const snap = input.poll();
      const yaw = level.playerSpawnYaw;
      const p = player.position;
      run.tick(dt, snap, p, yaw, store.state);
      player.update(dt, snap, yaw, level.staticColliders);
      interactions.update(dt, { x: p.x, y: p.y, z: p.z, yaw: player.getYaw(),
        held: !!snap.interactHeld, pressed: snap.interactPressed, blocked: !player.isGrounded() });
    }
    expect(received, 'Stopped at ' + player.position.toArray()).toEqual(SUN_KEYS.map(k => k.name));
    expect(store.state.sunKeys).toEqual(['hub', 'z1', 'z2', 'z3']);
  });

  it('lets every rival complete a heist on the island layout', () => {
    const bots = new LobbyBotManager();
    bots.init(new Map(), new Map(), new Map(), level.rivalBases, level.botWaypoints, new THREE.MeshStandardMaterial());
    bots.setTargetBotCount(7);
    const slots = ([1, 2, 3] as const).flatMap(zone =>
      level[`spawnsZ${zone}`].map(({ x, y, z }) => ({ zone, x, y, z, active: true, rarityRank: zone })));
    bots.setPlanner(new RivalPlanner(nav, { getSlots: () => slots }));
    const rivals = bots.getLeaderboardEntries(0).filter(b => !b.isPlayer);
    expect(rivals.length).toBe(7);
    const start = new Map(rivals.map(b => [b.id, b.cashPerSec]));
    let high = 0, missed = 0;
    for (let tick = 0; tick < 120 * 30; tick++) {
      bots.update(1 / 30);
      bots.forEachBotPosition((x, y, z) => {
        if (nav.heightAt(x, z) === null) missed++;
        high = Math.max(high, y);
      });
    }
    const idle = bots.getLeaderboardEntries(0).filter(b => !b.isPlayer && b.cashPerSec <= start.get(b.id)!);
    expect(idle).toEqual([]);
    expect(missed).toBe(0);
    expect(high).toBeLessThan(1.5);
  });

  it('opens a direct Laser Hall route when unlocked and closes it again after reset', () => {
    const check = () => nav.findPath(-40, 0, 0, -40, 0, -20).points;
    const length = check().length;
    expect(nav.heightAt(-40, -13)).toBeGreaterThan(3);
    plaza.setLaserOpen(true);
    nav.refresh();
    expect(nav.heightAt(-40, -13)).toBe(0);
    expect(check().length).toBeLessThan(length);
    plaza.setLaserOpen(false);
    nav.refresh();
    expect(nav.heightAt(-40, -13)).toBeGreaterThan(3);
  });

  it('keeps the three escape tunnels, loot and six course entrances open', () => {
    for (const t of TUNNELS) {
      reachable(t.x + Math.sin(t.yaw), t.z + Math.cos(t.yaw));
      reachable(t.exitX, t.exitZ);
    }
    for (const p of [...level.spawnsZ1, ...level.spawnsZ2, ...level.spawnsZ3]) {
      expect(level.staticColliders.some(c => c.enabled !== false &&
        c.minY < p.y + 1.3 && c.maxY > p.y + 0.1 &&
        c.minX < p.x + 0.38 && c.maxX > p.x - 0.38 &&
        c.minZ < p.z + 0.38 && c.maxZ > p.z - 0.38), 'loot at ' + p.toArray()).toBe(false);
    }
    for (const { door, shell } of COURSES) {
      if (door.side === 'n') reachable(door.center, shell.minZ - 1);
      else if (door.side === 'w') reachable(shell.minX - 1, door.center);
      else throw new Error('Check new course entrance');
    }
  });

  it('swaps the cottage and its collision together for the house tower', () => {
    const cottage = level.arenaGroup.getObjectByName('player_starter_cottage')!;
    plaza.showStarter(false);
    nav.refresh();
    expect(cottage.visible).toBe(false);
    expect(nav.heightAt(HOUSE_TOWER.x, HOUSE_TOWER.z)).toBe(0);
    plaza.showStarter(true);
    nav.refresh();
    expect(cottage.visible).toBe(true);
    expect(nav.heightAt(HOUSE_TOWER.x, HOUSE_TOWER.z)).toBeGreaterThan(6);
  });

  it('restores neighboring scenery without changing the shortcut state after map previews', () => {
    const bank = level.arenaGroup.getObjectByName('gold_bank')!;
    const walls = level.arenaGroup.getObjectByName('island_z1')!;
    const gate = plaza.group.getObjectByName('shortcut_gate_-40')!;
    plaza.setLaserOpen(true);
    setOverview('z2');
    expect([bank, walls, plaza.group].every(group => !group.visible)).toBe(true);
    setOverview('hub');
    expect(plaza.group.visible).toBe(true);
    expect(bank.visible).toBe(false);
    setOverview(null);
    expect([bank, walls, plaza.group].every(group => group.visible)).toBe(true);
    expect(gate.visible).toBe(false);
    plaza.setLaserOpen(false);
  });

  it('checks the moving weight against the player instead of its entire swing area', () => {
    const center = { x: -46, y: 0, z: -34 };
    expect(swingPendulum(0, center)).toBe(true);
    expect(swingPendulum(1, center)).toBe(false);
    expect(swingPendulum(0, { ...center, z: -38 })).toBe(false);
  });
});
