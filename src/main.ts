import { courseRoute, doorApproach, pieceIndexAt } from './advanced/parkour/CourseRoute';
import { activeMutators, DECOY_CAGE_CHANCE, DRONE_PATROL_ALERTNESS, HEAT_INFO, HEAT_LADDER, heatTier, MOTION_SENSOR_RANGE_MULT, TIMED_DOOR } from './data/heatConfig';
import { DashSystem } from './systems/DashSystem';
import { SecurityDirector, SecurityVisuals, buildSecurityDef } from './advanced/security/SecurityDirector';
import { VaultRuntime } from './advanced/parkour/VaultRuntime';
import { IslandEvents } from './world/IslandEvents';
import { showcaseCollider, vaultShowcase } from './world/VaultShowcase';
import { courseRank, recordCourse } from './data/vaultCollection';
import { COURSES } from './data/courseConfig';
import './styles/tokens.css';
import './styles/components.css';
import './styles/hud.css';
import './styles/modals.css';
import './styles/mobile.css';
import * as THREE from 'three';
import { injectIconSprite, createIcon } from './ui/icons';
import { keyAvoid, patrolCrossing, SUN_KEYS, type KeyId } from './data/sunKeys';
import { heistEscapes, LANDING, ZIP_SECONDS } from './world/HeistEscapes';
import { ATTACKS, BOSS_SECONDS, DROP, HeistBoard, jobs, ROOFS } from './systems/HeistBoard';
import { heistSites } from './world/HeistSites';
import { sunKeyHunt } from './world/SunKeyHunt';
import './styles/islandUI.css';
import './styles/board.css';
import './styles/jobs.css';
import { ISLAND_JOBS, bankJob, type IslandJob, type JobResult } from './data/islandJobs';
import { IslandJobRun } from './systems/IslandJobRun';
import { JobPier, jobEntrances } from './world/islands/JobPiers';
import { IslandRunHud } from './ui/IslandJobsPanel';
import { Toasts, toastSink } from './ui/Toasts';
import { NotificationLog } from './ui/NotificationLog';
import { NotificationDirector } from './ui/notify/NotificationDirector';
import { AudioManager } from './core/AudioManager';
import { EventBus } from './core/EventBus';
import { GameEngine, type ZoneLightId } from './core/GameEngine';
import { InputManager } from './core/InputManager';
import type { AABB } from './core/Physics';
import { MUTATIONS, RARITY_COLORS, RARITY_RANK, RELIC_BY_ID, isEpicOrHigher, type Rarity } from './data/lootConfig';
import { HOLD_TIME_BY_RARITY, Interactions } from './advanced/interact/Interactions';
import { StealPromptUI } from './ui/StealPromptUI';
import { EGG_TIERS, type EggTierId } from './data/petConfig';
import { LobbyBotManager } from './entities/LobbyBotManager';
import { PetFollower } from './entities/PetFollower';
import { PlayerController } from './entities/PlayerController';
import { WardenAI } from './entities/WardenAI';
import { AdManager } from './sdk/AdManager';
import { CrazyGamesService } from './sdk/CrazyGamesService';
import { GameStore } from './state/GameStore';
import { SaveManager } from './state/SaveManager';
import { AnalyticsTracker } from './systems/AnalyticsTracker';
import { BlackMarketSystem, formatCountdownMmSs } from './systems/BlackMarketSystem';
import { EconomySystem } from './systems/EconomySystem';
import { getDailyChestStatus } from './systems/DailyChestSystem';
import { GadgetSystem } from './systems/GadgetSystem';
import { QuestSystem } from './systems/QuestSystem';
import { TutorialSystem } from './systems/TutorialSystem';
import { evaluatePedestalPlacement, TycoonSystem } from './systems/TycoonSystem';
import { FloatingText, type WorldLabelItem } from './ui/FloatingText';
import { formatCash, HudController } from './ui/HudController';
import { MobileControls } from './ui/MobileControls';
import { BOOST_COIN_COST, ModalManager, triggerHouseFloorCelebration } from './ui/ModalManager';
import { ADS_ENABLED } from './sdk/AdManager';
import { islandMapButton } from './ui/TitleScreen';
import { heistArt } from './ui/art/Heist';
import { ArenaDecor } from './world/ArenaDecor';
import { BlobShadowPool, type BlobShadowEntry } from './world/BlobShadowPool';
import { CoinPool } from './world/CoinPool';
import { HazardManager } from './world/HazardManager';
import { HouseTower } from './world/HouseTower';
import {
  distanceToAABBXZ,
  LevelLoader,
  resolveZoneAtPoint,
  type InteractiveHubNode,
  type ZoneId,
} from './world/LevelLoader';
import { LootSpawner } from './world/LootSpawner';
import { buildIslands } from './world/islands/Islands';
import { sceneryFocus } from './world/islands/Scenery';
import { TUNNELS } from './world/islands/HeistRoutes';
import { LOBBY_BOT_PROFILES } from './data/botConfig';
import { ParticlePool } from './world/ParticlePool';
import { installAdvancedFeatures } from './advanced/AdvancedFeatures';
import { buildAdvancedAvoidPoints, buildHazardAvoidPoints } from './advanced/levelAvoid';
import { availablePurchases, MILESTONE_EVERY, vaultLevel } from './data/baseTierConfig';
import { HOUSE_TOWER } from './data/layoutV4';
import { computeGoals, type Goal } from './systems/GoalDirector';
import {
  getNextPlotExpansion,
  TYCOON_PADS, TYCOON_PAD_BY_ID, PLOT_EXPANSION_BY_PAD_ID,
  getUnlockedPedestalIndices,
  isPadAvailable,
} from './data/tycoonConfig';
import { canEnterZone, zoneLockedLabel } from './data/zoneAccessConfig';
import { getCarryCapacity } from './advanced/carry/CarryStack';
import { getSpeedUpgradeCost, MAX_SPEED_LEVEL } from './data/speedConfig';
import type { GuideTarget } from './advanced/guide/GuideArrows';
import { LOCATOR_SHOW_SEC } from './advanced/guide/GuideDirector';
import { LocatorCompass } from './ui/LocatorCompass';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const hudRoot = document.getElementById('hud-root') as HTMLElement;
  const floatingRoot = document.getElementById('floating-root') as HTMLElement;
  const mobileRoot = document.getElementById('mobile-controls-root') as HTMLElement;
  const titleRoot = document.getElementById('title-root') as HTMLElement;
  const modalRoot = document.getElementById('modal-root') as HTMLElement;
  const loadingOverlay = document.getElementById('loading-overlay') as HTMLElement;
  const loadingBarFill = document.getElementById('loading-bar-fill') as HTMLElement;
  const loadingPct = document.getElementById('loading-pct') as HTMLElement;
  const loadingStatus = document.getElementById('loading-status')!;
  document.getElementById('loading-art')!.innerHTML = heistArt;
  const progress = (percent: number, message: string) => {
    loadingBarFill.style.width = loadingPct.textContent = Math.round(percent) + '%';
    loadingStatus.textContent = message;
  };
  const mode = import.meta.env.DEV ? new URLSearchParams(location.search).get('islandRun') : null;
  const qa = mode === 'mobile' || mode === 'desktop' || mode === 'heist' || mode === 'journey' || mode === 'crew' || mode === 'parkour' || mode === 'events' || mode === 'jobs' ? mode : null;
  const levelLoader = new LevelLoader();
  const levelReady = levelLoader.loadAll(pct =>
    progress(pct * 0.88, pct < 70 ? 'Building the islands…' : 'Placing the relics…'));

  injectIconSprite();
  const toasts = new Toasts(hudRoot, { maxVisible: 2 });
  let onNotifySound: ((priority: 0 | 1) => void) | null = null;
  const baseSink = toastSink(toasts);
  // V4 D5: every popup goes through the director (priority, batching, quiet mode).
  const notifier = new NotificationDirector({
    showBanner: (n) => {
      onNotifySound?.(0);
      baseSink.showBanner(n);
    },
    showToast: (n) => {
      onNotifySound?.(1);
      baseSink.showToast(n);
    },
    showChip: (n) => baseSink.showChip(n),
  });
  notifier.on('quiet', () => toasts.setQuiet(notifier.isQuiet));
  const bus = new EventBus();
  const notifyLog = new NotificationLog(modalRoot, notifier, {
    onOpenChange: open => bus.emit(open ? 'MODAL_OPENED' : 'MODAL_CLOSED', { modalId: 'notifications' }),
  });
  const locatorCompass = new LocatorCompass(hudRoot);

  const sdk = new CrazyGamesService(bus);
  if (!qa) await sdk.init();
  sdk.loadingStart();

  const store = new GameStore(bus);
  const saveManager = new SaveManager(store, bus, !qa);
  saveManager.setTitleMode(true);
  saveManager.setCloudAdapter(sdk.getCloudStorageAdapter());

  const audio = new AudioManager(bus);
  // The game starts automatically. Web Audio needs an actual user gesture.
  let hasPlayed = false;
  const unlock = () => {
    hasPlayed = true;
    audio.unlock();
  };
  for (const event of ['pointerdown', 'touchend', 'keydown']) {
    document.addEventListener(event, unlock, { once: true, capture: true });
  }
  const input = new InputManager();
  const engine = new GameEngine(canvas, input, bus);
  const adManager = new AdManager(sdk, engine, audio, bus);

  // The map preview and startup both suspend input until the player view is ready.
  let viewingMap = true;
  let touchDetected = false;
  onNotifySound = (priority) => {
    if (!viewingMap) audio.playNotificationChime(priority);
  };
  const mobileControls = new MobileControls(mobileRoot, input);
  bus.on('MODAL_OPENED', () => mobileControls.reset());
  window.addEventListener('blur', () => mobileControls.reset());
  input.attach(
    canvas,
    () => {
      touchDetected = true;
      if (!viewingMap) mobileControls.show();
    },
    qa === 'mobile' || (import.meta.env.DEV && qa && new URLSearchParams(location.search).has('touch'))
      ? 'mobile' : qa === 'jobs' || qa === 'desktop' ? 'desktop' : sdk.getDeviceType()
  );

  const floatingText = new FloatingText(floatingRoot, bus);
  const particlePool = new ParticlePool(bus);
  engine.scene.add(particlePool.mesh);

  const [assets] = await Promise.all([levelReady, saveManager.load()]);
  if (import.meta.env.DEV && (qa === 'crew' || qa === 'events' || qa === 'parkour' || qa === 'jobs')) {
    for (const key of SUN_KEYS) store.collectSunKey(key.id);
    store.setTutorialDone(true);
    store.addCoins(1600);
    store.addCash(60000);
  }
  const board = new HeistBoard(store, (message,inRun)=>{
    notifier.notify({ key:inRun?'heist_run':'weekly', priority:inRun?0:1, text:message, variant:'gold', icon:'art-gem' });
    if (!inRun) void saveManager.save();
  });
  bus.on('LOOT_PLACED',()=>board.deposit());
  bus.on('PLAYER_CAUGHT',()=>board.caught());
  progress(92, 'Opening Home Plaza…');
  const { plaza, updateOcean, swingPendulum, setOverview } = buildIslands(assets.level);
  audio.setUserMuted(store.state.settings.muted);
  audio.setSfxVolume(store.state.settings.sfxVolume);
  audio.setMusicVolume(store.state.settings.musicVolume);
  engine.applyQualitySettings(store.state.settings.quality);
  engine.setReduceFlashing(store.state.settings.reduceFlashing);
  document.body.classList.toggle('sd-reduce-flashing', store.state.settings.reduceFlashing);

  const player = new PlayerController(store, bus, audio);
  const hazardManager = new HazardManager(store);
  const wardenAI = new WardenAI(store, bus);
  const lootSpawner = new LootSpawner(store, bus);
  const tycoonSystem = new TycoonSystem(store, bus);
  const economySystem = new EconomySystem(store, bus);
  const gadgetSystem = new GadgetSystem(store, bus);
  const petFollower = new PetFollower(store, bus);
  const lobbyBots = new LobbyBotManager();
  const coinPool = new CoinPool(store, bus, audio);
  const blackMarket = new BlackMarketSystem(store, bus);
  const analytics = new AnalyticsTracker(bus, sdk);
  const arenaDecor = new ArenaDecor(store);
  engine.setAdaptiveCallbacks({
    onParticleScale: (scale) => particlePool.setDensityScale(scale),
    onDecorVisible: (visible) => {
      arenaDecor.group.visible = visible;
    },
  });
  const blobShadows = new BlobShadowPool();
  const blobShadowEntries: BlobShadowEntry[] = Array.from({ length: 48 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    radius: 0.55,
  }));
  let blobShadowCount = 0;
  const pushBlobShadow = (x: number, y: number, z: number, radius: number): void => {
    if (blobShadowCount >= blobShadowEntries.length) return;
    const entry = blobShadowEntries[blobShadowCount]!;
    entry.x = x;
    entry.y = y;
    entry.z = z;
    entry.radius = radius;
    blobShadowCount += 1;
  };
  const questSystem = new QuestSystem(store, bus);
  const tutorialSystem = new TutorialSystem(store, bus);

  // Wire subsystem dependencies
  player.setPetSpeedBonusProvider(() => petFollower.getTotalSpeedBonus());
  player.setPetJumpBonusProvider(() => petFollower.getJumpBonus());
  player.setPetCarryBonusProvider(() => petFollower.getCarryBonus());
  player.setSpeedLevelProvider(() => store.state.speedLevel ?? 0);
  input.setCameraSensitivity(store.state.settings.cameraSensitivity ?? 1.0);
  input.setInvertAxes(Boolean(store.state.settings.invertX), Boolean(store.state.settings.invertY));
  wardenAI.setStealthMultiplierProvider(() => petFollower.getWardenStealthMultiplier());
  economySystem.setPetIncomeBonusProvider(() => petFollower.getTotalIncomeBonus());

  engine.scene.add(
    assets.level.arenaGroup,
    arenaDecor.group,
    coinPool.group,
    blobShadows.mesh,
    player.group,
    hazardManager.group,
    wardenAI.group,
    lootSpawner.group,
    tycoonSystem.group,
    gadgetSystem.group,
    petFollower.group,
    lobbyBots.group,
    tutorialSystem.group
  );

  // Initialize entities & systems from loaded GLB nodes
  player.initVisuals(
    assets.playerParts,
    assets.relicGeometries,
    assets.paletteMaterial,
    assets.level.playerSpawn,
    assets.facesTexture,
    assets.hatParts,
    assets.level.playerSpawnYaw
  );
  const crumbleColliders = hazardManager.init(
    assets.level.hazards,
    assets.level.launchPads,
    assets.paletteMaterial
  );
  // V4 D2: parkour vaults (blockout geometry + colliders from courseConfig).
  const vaults = new VaultRuntime(COURSES, {
    onEnter: () => notifier.setQuiet('course',true),
    onExit: () => notifier.setQuiet('course', false),
    onCheckpoint: (_course, piece) => {
      audio.playCheckpointChime();
      bus.emit('FLOATING_TEXT_REQUEST', { text: 'CHECKPOINT!', color: '#22c55e', position: { x: piece.x, y: piece.y + 2.2, z: piece.z }, scale: 1.2 });
      particlePool.spawnCheckpointPulse(piece.x, piece.y + 0.15, piece.z);
    },
    onFail: (course, reason) => {
      const p = vaults.respawnPoint(course.id);
      if (!p) return;
      // A relic taken from this vault's cage goes back into the cage.
      const returned = store.takeVaultLoot(course.id);
      for (const loot of returned) lootSpawner.returnToVault(course.id, loot);
      if (returned.length > 0) security.onLootReturned(course.id);
      interactions.cancel();
      player.teleportTo(p.x, p.y, p.z);
      engine.setCameraTarget(p.x,p.y,p.z,true);
      if (reason === 'laser') audio.playLaserSizzle();
      else audio.playVoidRespawn();
      particlePool.spawnVoidRespawnBurst(p.x, p.y + 0.3, p.z);
      bus.emit('FLOATING_TEXT_REQUEST', { text: reason === 'laser' ? 'ZAPPED!' : 'TRY AGAIN!', color: '#fb923c', position: { x: p.x, y: p.y + 2.2, z: p.z }, scale: 1.1 });
      const falls = vaults.fallsSinceCheckpoint(course.id);
      if (falls === 3) notifier.notify({ key: 'vault_tip', priority: 0, text: 'Assist on · More time to jump', variant: 'info', icon: 'star' });
    },
  });
  engine.scene.add(vaults.group);
  let attempt:IslandJobRun|null=null;
  let pier:JobPier|undefined;
  const animateEntrances=jobEntrances(assets.level.arenaGroup);
  let mapZone:KeyId|null=null;
  player.setCourseRulesProvider(() => attempt ? attempt.rules : vaults.courseRules());
  // V4 D1: persistent Vault-House tower (AG-3 house_tiers.glb, lazy-loaded after boot).
  const houseTower = new HouseTower(assets.paletteMaterial);
  engine.scene.add(houseTower.group);
  const syncHouseTower = () => {
    houseTower.sync(store.state.house ?? {}, store.state.rebirths);
    plaza.showStarter(!houseTower.collider.enabled);
  };
  levelLoader
    .loadHouseTiers()
    .then((g) => {
      houseTower.setGeometries(g);
      syncHouseTower();
    })
    .catch((e) => console.warn('[house] house_tiers.glb failed to load', e));
  store.subscribe(syncHouseTower);
  // V4 D3: vault security (camera + spotlight → suspicion; crack → alarm/lockdown shutter; vent).
  const security = new SecurityDirector(COURSES.map(buildSecurityDef), {
    onLevel: (def, level, prev) => {
      vaults.setLaserSpeed(def.courseId, level >= 2 ? 1.25 : 1);
      const inside = vaults.currentCourse()?.id === def.courseId;
      if (level === 1 && prev === 0 && inside) {
        audio.playAlertStinger(1);
        notifier.notify({ key: `sec_spotted`, priority: 0, text: 'Spotted by security! Cracking the cage now means LOCKDOWN', variant: 'danger', icon: 'lock' });
      } else if (level === 2) {
        audio.playAlertStinger(2);
        notifier.notify({ key: 'sec_alarm', priority: 0, text: `ALARM! Exit sealed for ${def.lockSec}s. Wait it out or take the vent`, variant: 'danger', icon: 'lock' });
      } else if (level === 3) {
        audio.playAlertStinger(3);
        notifier.notify({ key: 'sec_alarm', priority: 0, text: 'LOCKDOWN! Exit sealed. Escape through the vent!', variant: 'danger', icon: 'lock' });
      } else if (prev >= 2 && level <= 1) {
        if (!viewingMap) audio.playRelockClunk();
        if (prev === 2 && level === 1 && inside) {
          notifier.notify({ key: 'sec_open', priority: 1, text: 'Exit shutter open. Go go go!', variant: 'success', icon: 'check' });
        }
      }
    },
    onShutter: (def, closed) => {
      if (closed && !viewingMap && vaults.currentCourse()?.id === def.courseId) {
        const cx = (def.shutter.minX + def.shutter.maxX) * 0.5;
        const cz = (def.shutter.minZ + def.shutter.maxZ) * 0.5;
        particlePool.spawnLockPickSparks(cx, def.shutter.minY + 1.2, cz, 16);
      }
    },
  });
  const securityVisuals = new SecurityVisuals(security);
  // V4 D4 Heat tiers: each rebirth adds a security mutator (R5+ rotates daily).
  let heatAlertness = 1;
  let lastHeatRebirths = -1;
  const applyHeat = () => {
    const r = store.state.rebirths;
    if (r === lastHeatRebirths) return;
    const first = lastHeatRebirths < 0;
    lastHeatRebirths = r;
    const m = activeMutators(r);
    security.camRangeMult = m.includes('motion_sensors') ? MOTION_SENSOR_RANGE_MULT : 1;
    security.doorCycle = m.includes('timed_doors') ? TIMED_DOOR : null;
    security.decoyChance = m.includes('decoy_cages') ? DECOY_CAGE_CHANCE : 0;
    heatAlertness = m.includes('drone_patrol') ? DRONE_PATROL_ALERTNESS : 1;
    if (!first && r >= 1) {
      const newest = r <= HEAT_LADDER.length ? HEAT_LADDER[r - 1]! : null;
      const text = newest ? `Heat ${heatTier(r)}: ${HEAT_INFO[newest].label}. ${HEAT_INFO[newest].text}` : `Heat ${heatTier(r)}: security mutators now rotate daily`;
      notifier.notify({ key: 'heat_up', priority: 1, text, variant: 'purple', icon: 'lock' });
    }
  };
  applyHeat();
  store.subscribe(applyHeat);
  let locatorHeld = false;
  const dashSystem = new DashSystem(() => store.state.dashCharges ?? 0);
  engine.scene.add(securityVisuals.group);
  const allColliders: AABB[] = [...assets.level.staticColliders, ...crumbleColliders, ...vaults.colliders, ...security.colliders, ...security.doorColliders, houseTower.collider, houseTower.terminalCollider, showcaseCollider];
  engine.setStaticColliders(allColliders);
  let cameraCourse: string | undefined;

  wardenAI.init(assets.wardenParts, assets.level.wardenWaypoints, assets.paletteMaterial, assets.facesTexture);
  lootSpawner.init(
    assets.level.spawnsZ1,
    assets.level.spawnsZ2,
    assets.level.spawnsZ3,
    assets.relicGeometries,
    assets.paletteMaterial,
    vaults.cageSlots().map((c) => ({ zone: c.zone, pos: new THREE.Vector3(c.x, c.y, c.z), courseId: c.courseId, rarities: c.rarities as Rarity[] }))
  );
  tycoonSystem.init(
    assets.level.pads,
    assets.level.builds,
    assets.level.pedestals,
    assets.relicGeometries,
    assets.paletteMaterial
  );
  gadgetSystem.init(assets.level.grappleNodes);
  petFollower.init(assets.petGeometries, assets.paletteMaterial, assets.level.playerSpawn);
  coinPool.initBreadcrumbs();
  blackMarket.ensureInitialized();
  lobbyBots.init(
    assets.botParts,
    assets.petGeometries,
    assets.relicGeometries,
    assets.level.rivalBases,
    assets.level.botWaypoints,
    assets.paletteMaterial,
    assets.facesTexture
  );

  lobbyBots.setTargetBotCount(LOBBY_BOT_PROFILES.length);
  questSystem.wireEvents();
  tutorialSystem.init({
    getGoldBarPosition: () => lootSpawner.getTutorialTargetPosition(),
    getPedestal1Position: () => tycoonSystem.getPedestalPosition(0),
    getPad2Position: () => tycoonSystem.getPadPosition('pad_ped2'),
    getUpgradePosition: id => tycoonSystem.getPadPosition(id),
  });

  const activeZones: Record<ZoneId, boolean> = {
    hub: true,
    z1: true,
    z2: true,
    z3: true,
  };
  const syncShortcuts = () => {
    plaza.setLaserOpen(canEnterZone(2, store.state));
    const gate = assets.level.rebirthGate;
    if (!gate) return;
    const unlocked = store.state.rebirths >= gate.requiredRebirths;
    gate.collider.enabled = !unlocked;
    gate.mesh.visible = !unlocked;
  };
  syncShortcuts();

  const modalManager = new ModalManager(
    modalRoot,
    store,
    economySystem,
    adManager,
    bus,
    gadgetSystem,
    questSystem,
    blackMarket,
    audio
  );

  const openHouse = (focus?: { floor: number; room?: number }) =>
    modalManager.openHouseModal({
      getHouse: () => store.state.house ?? {},
      initialFloor: focus?.floor,
      focusRoom: focus?.room,
      onBuyRoom: (floor, room) => {
        const r = store.buyHouseTier(floor, room);
        const lvl = vaultLevel(store.state.house ?? {});
        if (r.ok && !r.newFloor && lvl % MILESTONE_EVERY !== 0) {
          audio.playPadBuy();
        }
        return r.ok;
      },
      onCelebrateFloor: (floor) =>
        triggerHouseFloorCelebration({
          confetti: { burst: (x, y, z) => advancedRef.current?.confetti(x, y, z) },
          cameraPullBack: (d, e) => engine.triggerCameraPullBack(d, e),
          origin: { x: HOUSE_TOWER.x, y: floor * HOUSE_TOWER.floorHeight, z: HOUSE_TOWER.z - HOUSE_TOWER.depth / 2 },
        }),
    });
  const advancedRef: { current: { confetti: (x: number, y: number, z: number) => void; guards: { onSteal: (zone: 1 | 2 | 3, x: number, z: number) => void } | null } | null } = { current: null };

  const marketHandlers = {
    onEggPurchased: (tier: EggTierId) => {
      notifier.notify({key:'market_egg',priority:1,variant:'gold',icon:'art-paw',text:EGG_TIERS[tier].name+' is incubating. Claim it in Pets.'});
    },
    onVoucherPurchased: (relicId: string) => {
      const cfg = RELIC_BY_ID[relicId];
      if (!cfg) return;
      store.addCash(cfg.baseCashPerSec * 25);
      store.recordDiscoveredRelic(cfg.id, 'normal');
      notifier.notify({ key: 'cash_gain', priority: 2, text: `${cfg.name} Voucher`, variant: 'gold', icon: 'coin', value: cfg.baseCashPerSec * 25, format: (t, n) => `+${formatCash(t)}${n > 1 ? ` ×${n}` : ''}` });
    },
    onBoostPurchased: () => {
      economySystem.activate2xCashBoost(180);
      notifier.notify({ key: 'boost', priority: 1, text: '2× Cash Boost Active!', variant: 'gold', icon: 'bolt' });
    },
  };

  let nearestInteractable: InteractiveHubNode | null = null;
  const triggerNearbyInteract = () => {
    if (!nearestInteractable || modalManager.isOpen()) return;
    if (nearestInteractable.kind === 'egg' && nearestInteractable.tier) {
      modalManager.openEggModal(nearestInteractable.tier);
    } else if (nearestInteractable.kind === 'rebirth') {
      modalManager.openRebirthModal();
    } else if (nearestInteractable.kind === 'black_market') {
      modalManager.openBlackMarketModal(marketHandlers);
    } else if (nearestInteractable.kind === 'shoe_shop') {
      openShoeShop();
    } else if (nearestInteractable.kind === 'aura_shop') {
      modalManager.openAuraShopModal();
    } else if (nearestInteractable.kind === 'ad_2x' || nearestInteractable.kind === 'ad_vip') {
      const isCash = nearestInteractable.kind === 'ad_2x';
      if (!isCash && store.state.unlockedGadgets.includes('cloak')) {
        notifier.notify({key:'booth',priority:1,text:'You own the Ghost Cloak. Equip it in the Vault Shop.',variant:'info',icon:'art-ghost'});
        return;
      }
      const grant = () => (isCash ? economySystem.activate2xCashBoost(180) : gadgetSystem.activateVipTrial('cloak', 180));
      if (adManager.adsEnabled) {
        void adManager.showRewarded(isCash ? 'booth_2x_cash' : 'booth_vip_trial').then((ok) => {
          if (ok) grant();
        });
      } else {
        // No-ads launch: the booths sell the same boosts for coins.
        const cost = isCash ? BOOST_COIN_COST.cash : BOOST_COIN_COST.vip;
        if (store.spendCoins(cost)) {
          grant();
          bus.emit('SAVE_REQUESTED',{immediate:true});
          audio.playPadBuy();
          notifier.notify({ key: 'booth', priority: 1, text: isCash ? '2× Cash for 3 minutes!' : 'Ghost Cloak trial for 3 minutes!', variant: 'gold', icon: 'bolt' });
        } else {
          audio.playErrorBuzz();
          notifier.notify({ key: 'booth', priority: 1, text: `Need ${cost} coins. Collect coins on a run or open a secret chest.`, variant: 'danger', icon: 'coin' });
        }
      }
    }
  };

  const toggleMute = (): boolean => {
    const next = !store.state.settings.muted;
    store.setMuted(next);
    audio.setUserMuted(next);
    void saveManager.save();
    return next;
  };
  const toggleQuality = (): void => {
    const next = store.state.settings.quality === 'high' ? 'low' : 'high';
    store.setQuality(next);
    void saveManager.save();
  };
  const toggleReduceFlashing = (): void => {
    const next = !store.state.settings.reduceFlashing;
    store.setReduceFlashing(next);
    document.body.classList.toggle('sd-reduce-flashing', next);
    void saveManager.save();
  };

  const openDailyModal = () =>
    modalManager.openDailyChestModal((rewardCash, streak) => {
      audio.playFanfare();
      notifier.notify({ key: 'daily_claim', priority: 1, text: `Daily Day ${streak}! +${formatCash(rewardCash)} claimed!`, variant: 'gold', icon: 'gift' });
    });

  const openLeaderboard = () =>
    modalManager.openLeaderboardModal(
      () => lobbyBots.getLeaderboardEntries(store.cashPerSec),
      () => lobbyBots.isPlayerRaidsEnabled(),
      (next) => lobbyBots.setPlayerRaidsEnabled(next)
    );

  const settingsExtraHandlers = {
    isGuideEnabled: () => advanced.guide.enabled,
    onToggleGuide: () => {
      const next = !advanced.guide.enabled;
      advanced.guide.enabled = next;
      try {
        localStorage.setItem('sd_guide', next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    },
    isHapticsEnabled: () => {
      try {
        return localStorage.getItem('sd_haptics') !== '0';
      } catch {
        return true;
      }
    },
    onToggleHaptics: () => {
      let current = true;
      try {
        current = localStorage.getItem('sd_haptics') !== '0';
      } catch {
        /* ignore */
      }
      const next = !current;
      try {
        localStorage.setItem('sd_haptics', next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    },
    onChangeCameraSensitivity: (v: number) => {
      input.setCameraSensitivity(v);
      void saveManager.save();
    },
    onToggleInvertX: () => {
      store.setInvertX(!store.state.settings.invertX);
      input.setInvertAxes(Boolean(store.state.settings.invertX), Boolean(store.state.settings.invertY));
      void saveManager.save();
    },
    onToggleInvertY: () => {
      store.setInvertY(!store.state.settings.invertY);
      input.setInvertAxes(Boolean(store.state.settings.invertX), Boolean(store.state.settings.invertY));
      void saveManager.save();
    },
  };

  const openShoeShop = () =>
    modalManager.openShoeShopModal(() => {
      hud.triggerSpeedLines(1.0);
    });

  const hud = new HudController(hudRoot, store, bus, {
    isSurplus: () => board.surplus,
    petCarryBonus: () => petFollower.getCarryBonus(),
    onOpenShop: () => modalManager.openShopModal('gadgets'),
    onOpenPets: () => modalManager.openPetIndexModal(),
    onOpenQuests: () => modalManager.openQuestsModal(),
    onOpenRebirth: () => modalManager.openRebirthModal(),
    onOpenSettings: () =>
      modalManager.openSettingsModal(toggleMute, toggleQuality, toggleReduceFlashing, settingsExtraHandlers),
    onOpenDaily: openDailyModal,
    onOpenLeaderboard: openLeaderboard,
    onOpenMarket: () => modalManager.openBlackMarketModal(marketHandlers),
    onOpenShoes: openShoeShop,
    onOpenMore: () =>
      modalManager.openMoreMenuModal({
        onIslandJobs: () => showIslandJobs(),
        onHeists: board.unlocked ? showHeists : undefined,
        onOpenShop: () => modalManager.openShopModal('gadgets'),
        onOpenHouse: () => openHouse(),
        onOpenShoes: openShoeShop,
        onOpenAuras: () => modalManager.openAuraShopModal(),
        onOpenQuests: () => modalManager.openQuestsModal(),
        onOpenMarket: () => modalManager.openBlackMarketModal(marketHandlers),
        onOpenDaily: openDailyModal,
        onOpenLeaderboard: openLeaderboard,
        onOpenRebirth: () => modalManager.openRebirthModal(),
        onTriggerEmote: () => player.triggerEmote(),
        onToggleMinimap: () => hud.toggleMinimap(),
        questClaimableCount: questSystem.getClaimableCount(),
        marketLabel: `Refreshes in ${formatCountdownMmSs(blackMarket.getRemainingMs())}`,
      }),
    onTriggerInteract: triggerNearbyInteract,
    onTriggerEmote: () => player.triggerEmote(),
  });
  hud.mountTopRightControl(notifyLog.bellEl);
  let lastObservedSpeedLv = store.state.speedLevel ?? 0;
  store.subscribe(() => {
    const curLv = store.state.speedLevel ?? 0;
    if (curLv > lastObservedSpeedLv) {
      hud.triggerSpeedLines(1.0);
    }
    lastObservedSpeedLv = curLv;
  });
  hud.setQuestDot(questSystem.getClaimableCount() > 0);
  hud.setObjectiveOverride(tutorialSystem.getObjectiveDisplay());

  // V4 AG-2: feed GoalDirector Short/Mid/Long goals + Vault Level bar onto HUD top-left.
  let trackedKey: KeyId | null = null;
  let pinnedPad: string | null = null;
  const routeTools = document.createElement('div');
  routeTools.className = 'route-tools';
  const huntButton = document.createElement('button');
  const huntText = document.createElement('span');
  const wantedMeter = document.createElement('small');
  wantedMeter.className = 'wanted-meter';
  const huntLabel = document.createElement('span');
  huntLabel.append(huntText,wantedMeter);
  huntButton.append(createIcon('sun-key'), huntLabel);
  const centerCamera = document.createElement('button');
  centerCamera.setAttribute('aria-label', 'Center camera behind player');
  centerCamera.title = 'Center camera (C)';
  centerCamera.append(createIcon('art-locate'));
  const recenter = () => {
    if (viewingMap || modalManager.isOpen() || notifyLog.isOpen()) return;
    engine.resetFollowCamera(attempt?.job.yaw ?? player.getYaw());
  };
  centerCamera.onclick = recenter;
  window.addEventListener('keydown', e => {
    const cameraKey = e.code === 'KeyC' || e.key?.toLowerCase() === 'c';
    if (cameraKey && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) recenter();
  });
  const mapButton = islandMapButton(titleRoot, zone => {
    const open = zone !== null;
    if (viewingMap !== open) {
      viewingMap = open;
      bus.emit(open ? 'MODAL_OPENED' : 'MODAL_CLOSED', { modalId: 'island_map' });
      for (const layer of [hudRoot, floatingRoot, mobileRoot]) layer.classList.toggle('hidden', open);
    }
    mapZone=zone;
    engine.setMapView(zone);
    setOverview(zone);
    lootSpawner.setOverview(zone);
    vaults.setOverview(zone ? { hub: 0, z1: 1, z2: 2, z3: 3 }[zone] : null);
  },id=>showIslandJobs(id));
  const eventButton = document.createElement('button');
  eventButton.className = 'island-event';
  eventButton.hidden = true;
  eventButton.append(createIcon('art-coin'), document.createElement('span'));
  routeTools.append(huntButton, mapButton, centerCamera);
  hudRoot.querySelector('.hud-top-left')?.prepend(routeTools,eventButton);
  const renderRoute = () => {
    const key = SUN_KEYS.find(k => k.id === trackedKey);
    const label = board.busy ? 'Run options' : board.unlocked ? 'Weekly heists' : (key ? key.name : 'Sun Keys') + '  ' + store.state.sunKeys.length + '/4';
    const heat = board.wanted ? 'Wanted '+board.wanted+'/5' : '';
    if (huntText.textContent !== label || wantedMeter.textContent !== heat) {
      wantedMeter.textContent = heat;
      wantedMeter.hidden = !heat;
      huntButton.classList.toggle('hot-run', board.wanted >= 4);
      huntText.textContent = label;
      huntButton.ariaLabel = heat ? label+' · '+heat : label;
      huntButton.title = label;
    }
  };
  renderRoute();
  store.subscribe(renderRoute);
  const showJournal = () => modalManager.openHunt(trackedKey, id => {
    if (!board.busy) board.route = null;
    events.pinned = false;
    trackedKey = id;
    pinnedPad = null;
    renderRoute();
    if (id) notifier.notify({ key: 'hunt_hint', priority: 1, icon: 'star', variant: 'gold',
      text: store.heldLoot ? 'Deposit your relic first, then follow the key trail.' : SUN_KEYS.find(k => k.id === id)!.hint });
  });
  const showHeists = () => modalManager.openHeists(board, route=>{
    events.pinned = false;
    board.route = route;
    trackedKey = null;
    pinnedPad = null;
    if (!route) return;
    const hints = {
      builder: 'Follow the gold trail to a relic.',
      cache: 'Search on foot. Watch for a change from cold to warm.',
      crew: 'Follow the purple trail to Gold Bank.',
      boss: board.bossActive ? 'Reach the next seal before the timer ends.' : 'Challenge the Warden in Deep Vault.',
      bonus: 'Steal the extra gem, then escape or risk another safe.',
      tunnel: 'Hold Use at the shortcut. 15 coins come out of the haul.',
      roof: 'Take the lift and jump across both gaps for a bonus.',
    };
    notifier.notify({key:'job',priority:1,icon:'art-gem',variant:'gold',
      text:store.heldLoot ? 'Deposit your relic first.' : hints[route]});
  },showJournal);
  huntButton.onclick = () => board.unlocked ? showHeists() : showJournal();
  const openGoalTarget = (g: Goal) => {
    if (g.target.kind === 'pad') {
      if (!board.busy) board.route = null;
      events.pinned = false;
      pinnedPad = g.target.padId;
      trackedKey = null;
      renderRoute();
      notifier.notify({ key: 'plot_route', priority: 2, icon: 'star', variant: 'info', text: 'Follow the blue trail to ' + g.label });
      return;
    }
    if (g.target.kind === 'house') openHouse({ floor: g.target.floor, room: g.target.room });
    else if (g.target.kind === 'floor') openHouse({ floor: g.target.floor });
    else if (g.target.kind === 'rebirth') modalManager.openRebirthModal();
    else openHouse();
  };
  let lastGoalSig = '';
  const syncV4HudProgress = () => {
    const s = store.state;
    const house = s.house ?? {};
    // Hidden during the tutorial (it owns the objective line).
    if (tutorialSystem.isActive()) {
      if (lastGoalSig !== 'tut') hud.setGoalStack(null);
      lastGoalSig = 'tut';
      return;
    }
    const goals = computeGoals({
      cash: s.cash,
      rebirths: s.rebirths,
      house,
      unlockedPads: s.unlockedPads,
      plotStage: s.plotStage ?? 0,
    });
    // store.subscribe fires on every cash tick: only rebuild the DOM when something visible changed.
    const sig = goals.map((g) => `${g.id}|${g.label}|${Math.round(g.progress * 50)}|${g.affordable ? 1 : 0}`).join(';') + `#${vaultLevel(house)}`;
    if (sig === lastGoalSig) return;
    lastGoalSig = sig;
    hud.setGoalStack(
      goals.map((g) => ({
        id: g.id,
        tier: g.tier,
        label: g.label,
        progress: g.progress,
        costText: formatCash(g.cost),
        affordable: g.affordable,
        onSelect: () => openGoalTarget(g),
      }))
    );
    hud.setVaultLevel(vaultLevel(house));
  };
  syncV4HudProgress();
  store.subscribe(syncV4HudProgress);

  bus.on('HOUSE_TIER_PURCHASED', ({ floor, newFloor }) => {
    if (!newFloor) return;
    particlePool.spawnFloorFountain(HOUSE_TOWER.x, floor * HOUSE_TOWER.floorHeight, HOUSE_TOWER.z - HOUSE_TOWER.depth / 2);
    engine.triggerCameraPullBack(1.5, 5.5);
  });

  bus.on('QUEST_UPDATED', ({ claimableCount }) => {
    hud.setQuestDot(claimableCount > 0);
  });
  bus.on('TUTORIAL_STEP_CHANGED', ({step}) => {
    if (step === 'grab_gold_bar') lootSpawner.forceTutorialGoldBar();
    hud.setObjectiveOverride(tutorialSystem.getObjectiveDisplay());
    syncV4HudProgress();
  });
  bus.on('GOLDEN_HOUR_CHANGED', ({ active }) => {
    engine.setSkyGoldenHour(active);
    if (active) {
      audio.playFanfare();
      notifier.notify({ key: 'golden_hour', priority: 1, text: 'GOLDEN HOUR! 2× Mutation Luck for 60s', variant: 'gold', icon: 'star' });
    }
  });

  let lastRaidToastAt = 0;
  lobbyBots.setOnRivalRaid(() => {
    if (viewingMap) return;
    const now = performance.now();
    if (now - lastRaidToastAt < 35_000) return;
    lastRaidToastAt = now;
    notifier.notify({ key: 'rival_raid', priority: 3, text: 'A rival raided a base', variant: 'info', icon: 'star' });
  });

  bus.on('PAD_PURCHASED', ({ padId }) => {
    const label = TYCOON_PAD_BY_ID[padId]?.label ?? PLOT_EXPANSION_BY_PAD_ID[padId]?.label ?? 'Upgrade';
    notifier.notify({ key: `pad_${padId}`, priority: 3, text: `${label} unlocked`, variant: 'success', icon: 'check' });
  });
  bus.on('LOOT_PICKED_UP', ({ zone, position }) => {
    if (!tutorialSystem.isActive()) board.raiseWanted(1);
    coinPool.spawnBurst(position, zone === 3 ? 12 : zone === 2 ? 7 : 4, 1, zone === 3 ? 0.01 : 0);
  });
  blackMarket.setOnLegendaryStocked((countdownLabel) => {
    notifier.notify({ key: 'black_market', priority: 1, text: `Legendary in the Black Market for ${countdownLabel}!`, variant: 'gold', icon: 'star' });
  });
  coinPool.setOnDiamondFound(() => {
    notifier.notify({ key: 'diamond', priority: 3, text: 'Found a DIAMOND gem', variant: 'purple', icon: 'star' });
  });
  let nextRareNotice = 0;
  let nextBotNotice = 0;
  bus.on('RARE_LOOT_SPAWNED', ({ rarity, zone }) => {
    if (tutorialSystem.isActive() || board.busy || store.heldLoot || performance.now() < nextRareNotice ||
        (rarity !== 'legendary' && rarity !== 'mythic')) return;
    nextRareNotice = performance.now() + 90000;
    const zoneName = zone === 3 ? 'Deep Vault' : zone === 2 ? 'Laser Hall' : 'Gold Bank';
    notifier.notify({ key: 'rare_spawn', priority: 2, text: `${rarity.toUpperCase()} relic in ${zoneName}!`, variant: rarity === 'mythic' ? 'purple' : 'gold', icon: 'star' });
  });

  // Catch resolution: lasers/saws stun + drop relic in-place for 8s; Warden/Fall capture sends home (Save-Loot option)
  const handlePlayerHit = (
    reason: 'laser' | 'saw' | 'guard' | 'pendulum' | 'warden' | 'fall',
    hitOrigin?: { x: number; y: number; z: number } | null
  ) => {
    if (reason === 'laser' || reason === 'saw' || reason === 'guard' || reason === 'pendulum') {
      const dx = hitOrigin ? player.position.x - hitOrigin.x : Math.sin(player.getYaw());
      const dz = hitOrigin ? player.position.z - hitOrigin.z : Math.cos(player.getYaw());
      const len = Math.hypot(dx, dz) || 1;
      if (reason === 'guard') {
        if (events.caught()) notifier.notify({key:'bank_reset',priority:0,variant:'danger',icon:'lock',text:'Caught! Disable the three consoles again.'});
        board.caught();
      }
      else if (board.busy) board.raiseWanted(1);
      const knock = reason === 'guard' ? 9.5 : 8.5;
      const dropped = player.triggerHazardStun((dx / len) * knock, (dz / len) * knock, reason === 'guard' ? 0.75 : 0.6);
      if (reason === 'laser') {
        audio.playLaserSizzle();
      } else {
        audio.playCaught();
      }
      engine.triggerCameraShake(0.32, 0.22);
      if (dropped) {
        const drop = lootSpawner.spawnDroppedRelic(dropped, player.position, 8.0);
        advanced.tossRelic({
          target: drop.position,
          isAlive: () => lootSpawner.getDroppedRelics().includes(drop),
          geometry: assets.relicGeometries.get(dropped.meshName),
          material: assets.paletteMaterial,
          dirX: dx / len,
          dirZ: dz / len,
          ttl: 8.0,
          from: player.position,
        });
        const what = reason === 'guard' ? 'A guard knocked loose your' : 'Dropped';
        // C5: the rest of the stack scatters, each relic tossed in its own direction.
        const extra = store.takeStack();
        extra.forEach((loot, i) => {
          const a = Math.atan2(dz / len, dx / len) + (i % 2 === 0 ? 1 : -1) * (0.7 + 0.35 * i);
          const ex = Math.cos(a);
          const ez = Math.sin(a);
          const d2 = lootSpawner.spawnDroppedRelic(loot, player.position, 8.0);
          advanced.tossRelic({
            target: d2.position,
            isAlive: () => lootSpawner.getDroppedRelics().includes(d2),
            geometry: assets.relicGeometries.get(loot.meshName),
            material: assets.paletteMaterial,
            dirX: ex,
            dirZ: ez,
            ttl: 8.0,
            from: player.position,
          });
        });
        if (extra.length > 0) store.notify();
        notifier.notify({ key: 'dropped', priority: 0, text: `${what} ${dropped.name}${extra.length ? ` (+${extra.length} more)` : ''}! Grab it within 8s!`, variant: 'danger', icon: 'star' });
      }
      return;
    }

    const held = store.heldLoot;
    if (held && isEpicOrHigher(held.rarity) && adManager.canOfferSaveLoot()) {
      player.triggerCaught(reason, true);
      modalManager.openSaveLootModal(held, (saved) => {
        if (!saved) {
          store.heldLoot = null;
          store.carryStack = [];
          store.notify();
        }
        player.completeRespawn(saved);
      });
      return;
    }

    player.triggerCaught(reason, false);
    if (reason !== 'fall') {
      void adManager.showMidgame('death_non_rewarded');
    }
  };

  const worldLabelPool: WorldLabelItem[] = Array.from({ length: 24 }, () => ({
    kind: 'pad' as const,
    text: '',
    priceText: '',
    progress: 0,
    affordable: false,
    isVip: false,
    color: '#ffffff',
    position: new THREE.Vector3(),
    yOffset: 0,
  }));
  const activeWorldLabels: WorldLabelItem[] = [];
  const radarRelicTmp = new THREE.Vector3();
  const camPosTmp = new THREE.Vector3();

  // Claude track (CLAUDE_TRACK_PLAN.md): physics props, FX, birds, gamepad,
  // haptics, F3 debug. Self-contained in src/advanced; keep this call.
  // Guide arrows objective: tutorial step → carry relic home → buy an affordable pad → nearest relic.
  const guideTargetPos = new THREE.Vector3();
  const pickGuideTarget = (): GuideTarget | null => {
    if (attempt || viewingMap || player.isRespawning()) return null;
    // Secret stashes have a temperature clue only, even with Locate held.
    if (events.target && !store.heldLoot && !board.busy) return {
      position:guideTargetPos.set(events.target.x,.08,events.target.z),pinned:true,kind:'event',color:0xffb520,
    };
    if (board.searching) return null;
    const destination=board.target;
    if (destination) return {
      position:guideTargetPos.set(destination.x,(destination.y ?? 0)+.08,destination.z), pinned:true,
      kind:destination===DROP?(board.carrying?'drop':'donate'):board.bossActive?'seal':board.onRoof?'roof':board.route!, color:destination===DROP?0x17ce86:0xbc52ff,
      avoid: destination.z < -50 ? keyAvoid('z3') : undefined,
    };
    if (trackedKey && !store.heldLoot) {
      const key = SUN_KEYS.find(k => k.id === trackedKey);
      if (key) return { position: guideTargetPos.set(key.x, 0.08, key.z), color: 0xffc837, kind: 'key', pinned: true, avoid: keyAvoid(key.id) };
    }
    if (tutorialSystem.isActive() && board.route !== 'builder') {
      const t = tutorialSystem.getActiveTarget();
      const step = tutorialSystem.getStep();
      const kind = step === 'return_home' ? 'home' : step === 'buy_pad_2' ? 'buy' :
        step === 'laser_hall_hint' ? 'buy' : 'tutorial';
      const color = kind === 'home' ? 0x3ddc84 : kind === 'buy' ? 0x36e3ff : 0xffd34d;
      return t ? { position: guideTargetPos.copy(t), color, kind, pinned: kind !== 'tutorial' } : null;
    }
    const unlocked = store.state.unlockedPads;
    if (store.heldLoot) {
      const pedIdx = getUnlockedPedestalIndices(unlocked, store.state.plotStage ?? 0);
      let best: THREE.Vector3 | null = null;
      let bestScore = Infinity;
      for (const i of pedIdx) {
        const p = tycoonSystem.getPedestalPosition(i);
        if (!p) continue;
        const occupied = store.state.pedestals.find((e) => e.slotIndex === i);
        if (board.unlocked && !evaluatePedestalPlacement(occupied,store.heldLoot).canPlace) continue;
        const score = p.distanceTo(player.position) + (occupied ? 1000 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = p;
        }
      }
      return best ? { position: guideTargetPos.copy(best), color: 0x3ddc84, kind: 'home', pinned:board.route==='builder' } : null;
    }
    if (board.route === 'builder') {
      // The weekly run is for street loot. Keep its route out of optional parkour cages.
      let nearest = Infinity;
      for (const slot of guideSlots) {
        if (slot.vaultId || !slot.active || !slot.relic || !zoneOpen(slot.zone)) continue;
        const d = player.position.distanceToSquared(slot.position);
        if (d < nearest) {
          nearest = d;
          guideTargetPos.copy(slot.position);
        }
      }
      return Number.isFinite(nearest) ? {position:guideTargetPos, kind:'relic', color:0xffcc25, pinned:true} : null;
    }
    if (pinnedPad) {
      const pad = tycoonSystem.getPadPosition(pinnedPad);
      if (pad && !unlocked.includes(pinnedPad) && pad.distanceToSquared(player.position) > 2) {
        return { position: guideTargetPos.copy(pad), color: 0x36e3ff, kind: 'buy', pinned: true };
      }
      pinnedPad = null;
    }
    let cheapest: { id: string; cost: number } | null = null;
    for (const pad of TYCOON_PADS) {
      if (pad.cost <= store.state.cash && isPadAvailable(pad.id, unlocked) && (!cheapest || pad.cost < cheapest.cost)) {
        cheapest = pad;
      }
    }
    if (cheapest) {
      const p = tycoonSystem.getPadPosition(cheapest.id);
      if (p) return { position: guideTargetPos.copy(p), color: 0x36e3ff, kind: 'buy' };
    }
    const nextPlot = getNextPlotExpansion(store.state.plotStage ?? 0);
    if (nextPlot && store.state.cash >= nextPlot.cost) {
      const p = tycoonSystem.getPadPosition(nextPlot.padId);
      if (p) return { position: guideTargetPos.copy(p), color: 0x36e3ff, kind: 'buy' };
    }
    const curSpeedLv = store.state.speedLevel ?? 0;
    const speedCost = getSpeedUpgradeCost(curSpeedLv);
    if (curSpeedLv < 5 && speedCost > 0 && store.state.cash >= speedCost) {
      const shoeStall = assets.level.hubInteractables.find((i) => i.kind === 'shoe_shop');
      if (shoeStall) return { position: guideTargetPos.copy(shoeStall.position), color: 0x36e3ff, kind: 'buy' };
    }
    // Nearest relic the player is allowed to steal (zone gates).
    let bestSlot: { x: number; y: number; z: number } | null = null;
    let bestD = Infinity;
    for (const slot of guideSlots) {
      if (!slot.active || !slot.relic || !zoneOpen(slot.zone)) continue;
      const d = Math.hypot(slot.position.x - player.position.x, slot.position.z - player.position.z);
      if (d < bestD) {
        bestD = d;
        bestSlot = slot.position;
      }
    }
    return bestSlot ? { position: guideTargetPos.set(bestSlot.x, bestSlot.y, bestSlot.z), color: 0xffd34d, kind: 'relic' } : null;
  };
  const zoneOpen = (zone: 1 | 2 | 3) =>
    canEnterZone(zone, { unlockedPads: store.state.unlockedPads, rebirths: store.state.rebirths, speedLevel: store.state.speedLevel ?? 0 });
  const guideSlots = lootSpawner.getRelicSlots();
  // C8 chased mode: run home (plot centre ≈ player spawn) or to the hub safe zone.
  const guideSafePoints = [
    assets.level.playerSpawn,
    {
      x: (assets.level.safeZone.minX + assets.level.safeZone.maxX) / 2,
      y: 0,
      z: (assets.level.safeZone.minZ + assets.level.safeZone.maxZ) / 2,
    },
  ];
  tutorialSystem.setTrailVisible(false);

  // C6 interaction system + A4 StealPromptUI: one focused target, hold F (mobile USE / pad B) to steal.
  const interactions = new Interactions();
  tycoonSystem.registerPurchases(interactions);
  const events = new IslandEvents(assets.level.arenaGroup,interactions,(coins,final)=>{
    store.addCoins(coins);
    if (final) {
      player.celebrate();
      notifier.notify({key:'event_win',priority:1,variant:'gold',icon:'art-coin',text:events.info.name+' complete · +'+coins+' coins'});
      bus.emit('SAVE_REQUESTED',{immediate:true});
    } else {
      const {x,y,z}=player.position;
      bus.emit('FLOATING_TEXT_REQUEST',{text:'+1 coin',color:'#ffd34d',position:{x,y:y+2,z},scale:1});
    }
    audio.playPadBuy();
  },()=>advanced.guards?.onSteal(1,player.position.x,player.position.z));
  eventButton.onclick=()=>{
    if (!events.active) return;
    events.pinned=!events.pinned;
    if (events.pinned) {
      board.route=null;
      trackedKey=pinnedPad=null;
      renderRoute();
    }
  };
  const animateGallery = vaultShowcase(assets.level.arenaGroup, store, interactions, () => modalManager.openGallery());
  const alertHeist = (zone: 1 | 3) => {
    // During the seal countdown, the Warden fights alone. Guards join the escape.
    if (!board.bossActive) advanced.guards?.onSteal(zone,player.position.x,player.position.z);
    if (zone === 3) wardenAI.triggerExternalAlert();
    renderRoute();
  };
  const animateSites = heistSites(assets.level.arenaGroup,board,interactions,player.position,
    ()=>!store.heldLoot,()=>modalManager.openTwinVault(()=>{
      if (!board.takeRuby()) return;
      alertHeist(1);
      notifier.notify({key:'ruby',priority:0,icon:'art-ruby',variant:'gold',
        text:'Bank 35 coins at the green drop or tap Run options to risk it for 150.'});
    },()=>{board.alarm(); alertHeist(1);}), { alert: alertHeist, warden: wardenAI.position, celebrate:()=>player.celebrate() });
  const escapes = heistEscapes(assets.level.arenaGroup, board, interactions, kind => {
    interactions.cancel();
    const yaw = -Math.PI/2;
    if (kind === 'roof') {
      player.startGrapple(new THREE.Vector3(LANDING.x,1.7,LANDING.z),ZIP_SECONDS,0);
    } else {
      const point = kind === 'lift' ? ROOFS[0]! : LANDING;
      player.teleportTo(point.x,point.y+.1,point.z,yaw);
      engine.resetFollowCamera(yaw);
      engine.setCameraTarget(point.x,point.y+.1,point.z,true);
    }
    audio.playSpeedWhoosh();
  });
  const playerColliders = [...allColliders,...escapes.slabs];
  const animateKeys = sunKeyHunt(store, interactions, assets.level.arenaGroup, (name, reward, point) => {
    player.celebrate();
    if (trackedKey && store.state.sunKeys.includes(trackedKey)) trackedKey = null;
    renderRoute();
    if (board.unlocked) notifier.notify({ key:'board_unlock',priority:1,variant:'success',icon:'art-gem',text:'All four keys! Weekly heists and the Warden boss unlocked.' });
    notifier.notify({ key: 'sun_key', priority: 1, icon: 'sun-key', variant: 'gold', text: name + ' · ' + reward });
    bus.emit('PARTICLE_BURST', { color: 0xffc337, count: 26, position: point });
    audio.playPadBuy();
    void saveManager.save();
  });
  // A solo pier is an excursion. Keep the street simulation and its chase state
  // separate, and return to the same spot even after retrying from the map.
  let departure:{position:THREE.Vector3;yaw:number;camera:number};
  const jobHud=new IslandRunHud(hudRoot,()=>leavePier(),()=>{
    if(attempt) startPier(ISLAND_JOBS.find(base=>base.id===attempt?.job.id)!);
  },recenter);
  function showIslandJobs(selected?:KeyId,result?:JobResult) {
    const blocked=lobbyBots.getActiveRaidTarget()?.escaping ? 'Defend your vault first.' :
      board.busy || board.alarmWarning || store.heldLoot || vaults.currentCourse()
      ? 'Finish your current run and clear any alarm first.'
      : !result && (!player.isGrounded() || player.isRespawning() || player.isStunned())
        ? 'Stand on solid ground to start a heist.' : '';
    modalManager.openIslandJobs(selected,startPier,blocked,result);
  }
  function alignPier(yaw:number) {
    const p=player.position;
    engine.setCameraTarget(p.x,p.y,p.z,true);
    engine.resetFollowCamera(yaw);
  }
  function pierMode(active:boolean) {
    hudRoot.classList.toggle('island-running',active);
    mobileRoot.classList.toggle('island-running',active);
    floatingRoot.classList.toggle('hidden',active);
    engine.setParkourCamera(active);
    engine.setAutoFollow(!active && input.isTouchMode());
    engine.setStaticColliders(active?[]:allColliders);
    // The distant skyline overlaps the bank pier when viewed from offshore.
    const skyline=engine.scene.getObjectByName('sky_islands');
    if(skyline) skyline.visible=!active;
    interactions.cancel();
    mobileControls.reset();
    mobileControls.setInteractVisible(false);
    input.clearInput();
  }
  function startPier(job:IslandJob) {
    if (!attempt) departure={position:player.position.clone(),yaw:player.getYaw(),camera:engine.getCameraYaw()};
    pier?.dispose();
    pierMode(true);
    petFollower.group.visible=false;
    attempt=new IslandJobRun(job,kind=>{
      if (kind==='miss') {
        audio.playVoidRespawn();
        alignPier(job.yaw);
      } else if (kind==='guardian') {
        engine.resetFollowCamera(job.yaw);
        audio.playAlertStinger(1);
      } else if (kind==='pulse') audio.playRelockClunk();
      else if (kind==='defeat') audio.playFanfare();
      else if (kind!=='launch') audio.playCheckpointChime();
    });
    pier=new JobPier(attempt.job);
    assets.level.arenaGroup.add(pier.group);
    attempt.place(player);
    alignPier(job.yaw);
    jobHud.reset(job);
    jobHud.update(attempt,input.isTouchMode());
  }
  function leavePier() {
    if(!attempt) return;
    const run=attempt;
    attempt=null;
    pier?.dispose();
    pier=undefined;
    pierMode(false);
    const {x,y,z}=departure.position;
    player.teleportTo(x,y,z,departure.yaw);
    alignPier(departure.camera);
    if(!run.finished) return;
    const result:JobResult=bankJob(store.state.collection.jobs,run.job,run.elapsed,run.misses);
    if (store.grantCosmetic(run.guard.aura)) result.reward=run.guard.aura;
    if(result.coins) store.addCoins(result.coins);
    if(result.diamonds) store.addDiamonds(result.diamonds);
    bus.emit('SAVE_REQUESTED',{immediate:true});
    player.celebrate();
    if(!pilot || pilot.complete(run)) showIslandJobs(run.job.id,result);
  }
  for (const job of ISLAND_JOBS) {
    const [x,z]=job.entrance;
    interactions.register({
      id:'pier_'+job.id,position:{x,y:1,z},radius:2.25,maxDy:2.6,holdTime:0,
      label:()=>job.title+' · Solo heist',color:'#10ddae',
      onComplete:()=>showIslandJobs(job.id),
    });
  }
  const interactPrompt = new StealPromptUI(hudRoot, 'F');
  const hubById = new Map<string, InteractiveHubNode>();
  for (const node of assets.level.hubInteractables) {
    const id = `hub_${node.id}`;
    hubById.set(id, node);
    interactions.register({
      id,
      position: node.position,
      radius: node.radius,
      maxDy: 2.6,
      label: () => formatInteractLabel(node),
      color: '#36e3ff',
      holdTime: 0,
      onComplete: () => {
        nearestInteractable = node;
        triggerNearbyInteract();
      },
    });
  }
  lootSpawner.pickupMode = 'interact';
  let lastCrackFxAt = 0;
  for (const slot of lootSpawner.getRelicSlots()) {
    interactions.register({
      id: `relic_${slot.index}`,
      position: slot.position,
      get radius() {
        return 1.7 + petFollower.getCoinMagnetBonus() * 0.18;
      },
      priority: 1,
      label: () => {
        const r = slot.relic;
        if (!r) return slot.vaultId ? 'Crack cage' : 'Steal';
        if (slot.vaultId) return `Crack cage · ${slot.mutation !== 'normal' ? `${MUTATIONS[slot.mutation].label} ` : ''}${r.name}`;
        const mut = slot.mutation !== 'normal' ? `${MUTATIONS[slot.mutation].label} ` : '';
        return `Steal · ${mut}${r.name}`;
      },
      color: () => (slot.relic ? RARITY_COLORS[slot.relic.rarity] : '#ffd34d'),
      holdTime: () => (slot.isTutorialTarget || !slot.relic ? 0.3 : HOLD_TIME_BY_RARITY[slot.relic.rarity]),
      canUse: () => !board.busy && lootSpawner.isSlotStealable(slot.index) && !player.isRespawning() && !player.isStunned(),
      locked: () => (zoneOpen(slot.zone) ? null : zoneLockedLabel(slot.zone)),
      onProgress: (t) => {
        if (!slot.vaultId || t <= 0 || t >= 1) return;
        const nowSec = performance.now() / 1000;
        audio.playCrackingTick(nowSec, t);
        if (nowSec - lastCrackFxAt >= 0.24) {
          lastCrackFxAt = nowSec;
          particlePool.spawnLockPickSparks(slot.position.x, slot.position.y + 0.55, slot.position.z, 6);
        }
      },
      onComplete: () => {
        const cracked = slot.vaultId;
        if (lootSpawner.tryPickupSlot(slot.index) && cracked) {
          particlePool.spawnLockPickSparks(slot.position.x, slot.position.y + 0.55, slot.position.z, 18);
          security.onCrack(cracked);
          const elapsed = vaults.finishTrial(cracked);
          const result = recordCourse(store.state.collection,cracked,elapsed);
          if (result) {
            if (result.coins) store.addCoins(result.coins);
            bus.emit('FLOATING_TEXT_REQUEST', {text:(result.gold?'GOLD ':'BEST ')+elapsed.toFixed(1)+'s'+
              (result.coins?' +'+result.coins+' coins':''), color:'#ffd34d', position:{x:slot.position.x,y:slot.position.y+2,z:slot.position.z},scale:1.2});
            bus.emit('SAVE_REQUESTED',{immediate:true});
          }
        }
      },
    });
  }
  // V4 D3: escape vents (open on alarm/lockdown) drop you at the vault door, in the guarded street.
  for (const def of security.defs) {
    interactions.register({
      id: `vent_${def.courseId}`,
      position: new THREE.Vector3(def.vent.x, def.vent.y + 0.3, def.vent.z),
      radius: 1.15,
      maxDy: 1.6,
      label: () => 'Escape vent',
      color: '#38bdf8',
      holdTime: 0.45,
      canUse: () => security.level(def.courseId) >= 2 && !player.isRespawning(),
      locked: () => (security.level(def.courseId) >= 2 ? null : 'Vent opens on alarm'),
      onComplete: () => {
        const o = security.useVent(def.courseId);
        if (!o) return;
        interactions.cancel();
        player.teleportTo(o.x, o.y, o.z, o.yaw);
        audio.playRelockClunk();
        particlePool.spawnVoidRespawnBurst(o.x, o.y + 0.35, o.z, 18);
        // Door guards turn to face the vent outlet; in Z3 the Warden comes running.
        advancedRef.current?.guards?.onSteal(def.zone, o.x, o.z);
        if (def.zone === 3) wardenAI.triggerExternalAlert();
        notifier.notify({ key: 'sec_vent', priority: 1, text: 'Out of the vent. Guards incoming, run home!', variant: 'danger', icon: 'lock' });
      },
    });
  }

  for (const tunnel of TUNNELS) {
    interactions.register({
      id: 'escape_' + tunnel.id,
      position: { x: tunnel.x, y: 0, z: tunnel.z },
      radius: 2.7,
      maxDy: 1.9,
      label: 'Escape tunnel',
      holdTime: 0.35,
      color: '#46ff97',
      onComplete: () => {
        interactions.cancel();
        player.teleportTo(tunnel.exitX, 0.1, tunnel.exitZ, tunnel.facing);
        engine.setCameraYaw(tunnel.facing);
        engine.setCameraTarget(tunnel.exitX, 0.1, tunnel.exitZ, true);
        audio.playSpeedWhoosh();
      },
    });
  }

  // V4 D1: House terminal (opens the AG-2 House shop).
  interactions.register({
    id: 'house_terminal',
    position: new THREE.Vector3(HOUSE_TOWER.terminal.x, HOUSE_TOWER.terminal.y + 0.5, HOUSE_TOWER.terminal.z),
    radius: 2.4,
    maxDy: 2.6,
    label: () => {
      const n = availablePurchases(store.state.house ?? {}, store.state.rebirths).filter((p) => p.cost <= store.state.cash).length;
      return n > 0 ? `Vault House · ${n} upgrade${n > 1 ? 's' : ''} ready` : 'Vault House';
    },
    color: '#38bdf8',
    holdTime: 0,
    onComplete: () => openHouse(),
  });
  bus.on('PLAYER_CAUGHT', ({ reason }) => {
    interactions.cancel();
    const why = reason === 'warden' ? 'The Warden caught you.' : 'You fell off the island.';
    notifier.notify({ key: 'respawn', priority: 0, variant: 'danger', icon: 'art-alert',
      text: why + ' Back to Home Plaza.' + (store.state.sunKeys.length ? ' Your keys are safe.' : '') });
  });
  bus.on('PLAYER_RESPAWNED', () => {
    mobileControls.reset();
    engine.resetFollowCamera(player.getYaw());
    engine.setCameraTarget(player.position.x, player.position.y, player.position.z, true);
  });

  // C2: live relic view for the rival planner (reuses objects; no per-frame allocs).
  const rivalSlotsCache = lootSpawner.getRelicSlots().filter((s) => !s.vaultId).map((s) => ({ zone: s.zone, x: 0, y: 0, z: 0, active: false, rarityRank: 0, src: s }));
  const rivalSlotView = () => {
    for (const r of rivalSlotsCache) {
      r.x = r.src.position.x;
      r.y = r.src.position.y;
      r.z = r.src.position.z;
      r.active = r.src.active && !!r.src.relic;
      r.rarityRank = r.src.relic ? RARITY_RANK[r.src.relic.rarity] : 0;
    }
    return rivalSlotsCache;
  };
  const advanced = (advancedRef.current = installAdvancedFeatures({
    scene: engine.scene,
    bus,
    input,
    colliders: allColliders,
    avoid: [
      ...buildAdvancedAvoidPoints(assets.level),
      // Keep flying props away from the introductory promenade and fountain.
      { x: -30, z: 20, r: 15 }, { x: -8, z: 15, r: 17 }, { x: 20, z: 16, r: 12 },
      // V4: no physics props inside vault shells or on the house footprint.
      ...[...COURSES.map((c) => c.shell), { minX: HOUSE_TOWER.x - 8, maxX: HOUSE_TOWER.x + 8, minZ: HOUSE_TOWER.z - 6, maxZ: HOUSE_TOWER.z + 5 }].flatMap((b) => {
        const pts: { x: number; z: number; r: number }[] = [];
        for (let x = b.minX; x <= b.maxX + 3; x += 3) for (let z = b.minZ; z <= b.maxZ + 3; z += 3) pts.push({ x: Math.min(x, b.maxX), z: Math.min(z, b.maxZ), r: 2.6 });
        return pts;
      }),
    ],
    isPaused: () => !!attempt || engine.isSimulationPaused(),
    highQuality: engine.renderer.shadowMap.enabled,
    getPlayer: () => player,
    getBotPositions: () => lobbyBots.getBotLabels().map((b) => b.position),
    getGuideTarget: pickGuideTarget,
    guideKey: () => events.target ?? board.target ?? store.heldLoot ?? board.route ?? trackedKey ?? tutorialSystem.getStep(),
    persistPlayTime: !qa,
    guideAvoid: buildHazardAvoidPoints(assets.level),
    getHeatAlertness: () => heatAlertness * (1 + .065 * board.wanted),
    guideRoute: (from, to, grid) => {
      if (board.onRoof) {
        return [{ x:from.x, y:from.y, z:from.z },
          ...ROOFS.slice(1).filter(p => p.x > from.x).map(p => ({ ...p, jump:true }))];
      }
      // V4 D6: through a vault, follow the course pieces (jump arcs) instead of the NavGrid.
      const shellOf = (x: number, z: number) => COURSES.find((c) => x >= c.shell.minX && x <= c.shell.maxX && z >= c.shell.minZ && z <= c.shell.maxZ) ?? null;
      const here = vaults.currentCourse();
      const there = shellOf(to.x, to.z);
      if (here) return [{ x: from.x, y: from.y, z: from.z }, ...courseRoute(here, pieceIndexAt(here, from.x, from.y, from.z), there === here ? 'cage' : 'exit')];
      if (!there) return null;
      const door = doorApproach(there);
      const street = grid.findPath(from.x, from.y, from.z, door.x, 0, door.z);
      if (!street.reached) return null;
      return [...street.points, ...courseRoute(there, 0, 'cage')];
    },
    getLocatorHeld: () => locatorHeld,
    isGuideRetired: () => store.state.tutorialDone && !tutorialSystem.isActive(),
    guards: {
      slots: [
        ...lootSpawner.getRelicSlots().filter((s) => !s.vaultId).map((s) => ({ zone: s.zone, x: s.position.x, y: s.position.y, z: s.position.z })),
        // V4 D3: one guard post at every vault door (the vent outlet chokepoint).
        ...security.defs.map((d) => ({ zone: d.zone, x: d.outlet.x, y: 0, z: d.outlet.z })),
      ],
      parts: assets.guardParts,
      material: assets.paletteMaterial,
      getPlayerView: () => ({
        x: player.position.x,
        y: player.position.y,
        z: player.position.z,
        carrying: board.carrying || store.heldLoot !== null,
        alarmZone: (events.security || board.alarmPursuit) && !vaults.currentCourse() &&
          resolveZoneAtPoint(assets.level.zoneBounds,player.position)==='z1' ? 1 : undefined,
        wanted: board.wanted,
        catchable: !viewingMap && !player.isRespawning() && !player.isStunned() && !player.isInvulnerable(),
        hidden: player.isCloaked(),
        topSpeed: player.getEffectiveSpeed(),
      }),
      isEnabled: () => !viewingMap && (board.busy || !tutorialSystem.isActive()),
      getDecoy: () => gadgetSystem.getActiveDecoyPosition(),
      onCatch: (g) => handlePlayerHit('guard', { x: g.x, y: g.y, z: g.z }),
      reduceFlashing: () => store.state.settings.reduceFlashing,
    },
    onNightFactor: (f) => {
      engine.setNightFactor(f);
      lootSpawner.nightBoost = f;
    },
    cyclePaused: () => viewingMap || tutorialSystem.isActive(),
    getSafePoints: () => guideSafePoints,
    getRivalSlots: () => rivalSlotView(),
    lod: [{ root: wardenAI.group, material: assets.paletteMaterial, farDist: 35 }],
    carry: {
      getStack: () => store.carryStack,
      getGeometry: (meshName) => assets.relicGeometries.get(meshName),
      material: assets.paletteMaterial,
      getYaw: () => player.getYaw(),
      isHidden: () => viewingMap || player.isRespawning(),
    },
    getExtraChaser: () => (wardenAI.getState() === 'CHASE' ? wardenAI.group.position : null),
  }));

  // Recompute routes only for layout changes, never for ordinary cash ticks.
  const layoutKey = () => [store.state.unlockedPads.length, canEnterZone(2, store.state),
    store.state.rebirths > 0, houseTower.collider.enabled].join('/');
  let lastLayout = layoutKey();
  store.subscribe(() => {
    const next = layoutKey();
    if (next === lastLayout) return;
    lastLayout = next;
    syncShortcuts();
    advanced.nav.refresh();
  });

  lobbyBots.setPlanner(advanced.rivals);
  wardenAI.setNavigation(advanced.nav);
  let prevVaultGrounded = true;

  engine.setTitleMode(false);
  engine.setCameraYaw(assets.level.playerSpawnYaw);
  if (import.meta.env.DEV && qa === 'parkour') {
    const index = Number(new URLSearchParams(location.search).get('course') ?? 0);
    const course = COURSES[index] ?? COURSES[0]!;
    const [start,next] = course.pieces;
    if(start && next) {
      player.teleportTo(start.x,start.y+.08,start.z,Math.atan2(start.x-next.x,start.z-next.z));
      engine.setCameraYaw(Math.atan2(start.x-next.x,start.z-next.z));
    }
  }
  engine.setCameraTarget(player.position.x, player.position.y, player.position.z, true);
  if (tutorialSystem.isActive()) {
    tutorialSystem.skipSwoop();
  }
  engine.precompile();
  const award = economySystem.checkOfflineEarnings().amount;
  if (award > 0) {
    store.addCash(award);
    notifier.notify({ key: 'welcome_back', priority: 1, text: `Your vault earned ${formatCash(award)} while you were away.`, variant: 'gold', icon: 'coin' });
  }
  if (!tutorialSystem.isActive() && getDailyChestStatus(store).canClaim) {
    notifier.notify({ key: 'daily_ready', priority: 1, text: 'Your daily chest is ready.', variant: 'gold', icon: 'gift' });
  }
  viewingMap = false;
  saveManager.setTitleMode(false);
  void saveManager.save();
  if (!qa) {
    saveManager.startAutoSave();
    window.addEventListener('pagehide', () => void saveManager.save());
    analytics.startSession();
  }
  if (touchDetected) mobileControls.show();
  let run;
  const pilot = import.meta.env.DEV && qa==='jobs' && !new URLSearchParams(location.search).has('manual')
    ? new (await import('./dev/JobPilot')).JobPilot(input,input.isTouchMode(),
      window.frameElement?.parentElement?.querySelector<HTMLOutputElement>('output[data-run]')) : null;
  if (import.meta.env.DEV && qa && qa !== 'parkour' && qa !== 'jobs') {
    const { IslandRun } = await import('./dev/IslandRun');
    const status = window.frameElement?.parentElement?.querySelector<HTMLOutputElement>('output[data-run]')
      ?? document.createElement('output');
    if (!status.isConnected) {
      status.style.cssText = 'position:fixed;bottom:0;left:0;width:100%;z-index:50;background:#071634ec;color:white;font:14px/1.4 monospace;text-align:center;pointer-events:none';
      document.body.append(status);
    }
    run = new IslandRun(advanced.nav, input, status, wardenAI.position);
    if (qa === 'crew') board.route='crew';
    else if (qa !== 'heist' && qa !== 'journey' && qa !== 'events') trackedKey = 'hub';
    renderRoute();
  }
  const replay = run;
  engine.start({
    onFixedTick: (dt, snap, simTime) => {
      if (pilot?.next && !attempt && player.isGrounded()) startPier(pilot.next);
      if (attempt) {
        const yaw=engine.getCameraYaw();
        pilot?.drive(attempt,player,yaw,snap);
        player.update(dt,snap,yaw,attempt.colliders);
        attempt.update(dt,player,snap);
        engine.setParkourCamera(true,attempt.bossActive);
        mobileControls.setInteractVisible(!!attempt.action,attempt.action.toUpperCase(),0);
        economySystem.update(dt);
        if(attempt.finished) leavePier();
        return;
      }
      if (replay && (qa !== 'heist' || !store.state.pets.length)) {
        const visitEgg = qa === 'heist' && !tutorialSystem.isActive() && store.state.cash >= EGG_TIERS.common.cost;
        const target = visitEgg ? assets.level.hubInteractables.find(n => n.id === 'egg_common')?.position ?? null :
          qa === 'heist' ? tutorialSystem.getActiveTarget() : null;
        const intro = qa === 'journey' && tutorialSystem.isActive();
        const weekly = (qa === 'journey' || qa === 'events') && !intro && board.unlocked;
        if (qa !== 'heist' && qa !== 'crew' && !intro && !weekly) {
          trackedKey = SUN_KEYS[store.state.sunKeys.length]?.id ?? null;
          renderRoute();
        }
        const tracked = weekly && (events.target || board.target || board.route === 'builder') ? pickGuideTarget() : null;
        replay.tick(dt, snap, player.position, engine.getCameraYaw(), store.state,
          intro ? { target:tutorialSystem.getActiveTarget(), step:tutorialSystem.getStep() } :
          weekly ? { target: tracked?.position ?? null, step:tracked?.kind ?? 'idle' } :
          qa === 'crew' ? { target:board.target ? {...board.target,y:0}:null, step:board.carrying?'drop':board.route ?? 'idle' } :
          qa === 'heist' ? { target, step: visitEgg ? 'egg' : tutorialSystem.getStep() } : undefined);
      }
      locatorHeld = Boolean(snap.locatorHeld);
      store.carryCapacity = getCarryCapacity(store.state.unlockedPads); // C5
      // Defer nonessential popups during a chase.
      notifier.setQuiet('chase', wardenAI.getState() === 'CHASE' || (advanced.guards?.guards.some((g) => g.state === 'chase') ?? false));
      notifier.update(dt);
      if (store.baseLockRemaining > 0) store.baseLockRemaining = Math.max(0, store.baseLockRemaining - dt);
      if (!viewingMap) {
        if (Math.abs(snap.moveX) > 0.05 || Math.abs(snap.moveZ) > 0.05 || snap.jumpPressed) {
          engine.skipIntroSwoop();
          tutorialSystem.skipSwoop();
        }
        gadgetSystem.update(dt, player, snap.gadgetPressed);
        if (dashSystem.update(dt, Boolean(snap.dashPressed), !vaults.currentCourse() && !player.isStunned() && !player.isRespawning(), player)) {
          audio.playSpeedWhoosh();
          bus.emit('PARTICLE_BURST', { color: 0xa78bfa, count: 10, position: { x: player.position.x, y: player.position.y + 0.6, z: player.position.z } });
        }
      }
      if (!viewingMap && !player.isRespawning()) board.tick(dt, player.position, wardenAI.position);
      events.update(dt,player.position,!viewingMap && !tutorialSystem.isActive() && !board.busy && !board.alarmWarning &&
        !vaults.currentCourse() && !store.heldLoot && !player.isRespawning());
      escapes.sync(dt);
      player.update(dt, snap, engine.getCameraYaw(), playerColliders);
      vaults.update(dt, player, engine.getCameraPosition(camPosTmp));
      const currentCourse = vaults.currentCourse()?.id;
      const inVaultNow = Boolean(currentCourse);
      if (currentCourse !== cameraCourse) {
        cameraCourse = currentCourse;
        hudRoot.classList.toggle('in-vault',inVaultNow);
        engine.setParkourCamera(inVaultNow);
        // Keep the physical shell solid. Only ignore the cutaway wall in the camera ray.
        engine.setStaticColliders(currentCourse ?
          allColliders.filter(c => vaults.shells.get(c) !== currentCourse) : allColliders);
      }
      const nowGrounded = player.isGrounded();
      if (inVaultNow && nowGrounded && !prevVaultGrounded && !viewingMap && !player.isRespawning()) {
        particlePool.spawnLandingDust(player.position.x, player.position.y + 0.06, player.position.z);
      }
      prevVaultGrounded = inVaultNow ? nowGrounded : true;
      security.update(dt, {
        x: player.position.x,
        y: player.position.y,
        z: player.position.z,
        insideCourseId: vaults.currentCourse()?.id ?? null,
        hidden: player.isCloaked() || player.isRespawning(),
        carrying: (cid) => store.heldLoot?.vaultId === cid || store.carryStack.some((l) => l.vaultId === cid),
      });
      player.syncHeldVisual(assets.relicGeometries);
      engine.setAutoFollow(input.isTouchMode());
      engine.setPlayerMoveContext(
        player.getYaw(),
        Math.hypot(player.velocity.x, player.velocity.z) > 0.4
      );

      activeZones.hub = true;
      activeZones.z1 = distanceToAABBXZ(player.position, assets.level.zoneBounds.z1) <= 70;
      activeZones.z2 = distanceToAABBXZ(player.position, assets.level.zoneBounds.z2) <= 70;
      activeZones.z3 = distanceToAABBXZ(player.position, assets.level.zoneBounds.z3) <= 70;

      const hazardRes = hazardManager.update(
        dt,
        player,
        activeZones,
        engine.getCameraPosition(camPosTmp)
      );
      audio.updateLaserHum(dt, hazardRes.nearestLaserDist, hazardRes.anyLaserWarmup);
      const hitPendulum = swingPendulum(simTime, player.position);
      if (!viewingMap && hitPendulum && !player.isInvulnerable() && !player.isStunned()) {
        handlePlayerHit('pendulum', { x: -46, y: 2.2, z: -34 });
      } else if (!viewingMap && hazardRes.hitReason && !player.isInvulnerable()) {
        handlePlayerHit(hazardRes.hitReason, hazardRes.hitOrigin);
      }

      wardenAI.wanted = board.wanted;
      wardenAI.sealPhase = board.seal;
      wardenAI.resting = board.recovery > 0 || !!board.pulse;
      const wardenCaught = wardenAI.update(
        dt,
        player,
        assets.level.safeZone,
        gadgetSystem.getActiveDecoyPosition(),
        !viewingMap && hazardRes.spotlightTriggered,
        assets.level.zoneBounds.z3
      );
      if (!viewingMap && wardenCaught && !player.isInvulnerable()) {
        if (board.bossActive) board.contact();
        else handlePlayerHit('warden');
      }

      const currentZone = resolveZoneAtPoint(assets.level.zoneBounds, player.position);
      analytics.trackZoneEntered(currentZone);
      lobbyBots.update(dt, {
        playerPos: player.position,
        playerZone: currentZone,
        zoneBounds: assets.level.zoneBounds,
        playerPedestalPos: tycoonSystem.getPedestalPosition(0) ?? new THREE.Vector3(0, 0.5, 33),
        hasPlayerRelics: () => hasPlayed && !viewingMap && !tutorialSystem.isActive() && !board.busy && !vaults.currentCourse() && !!store.raidTarget,
        stealFromPlayerPedestal: () => {
          // V4 D1: house defenses. Base lock (Door rooms) bounces every raid;
          // Guard rooms repel a share of the rest.
          const house = store.getHouseBonuses();
          if (store.baseLockRemaining > 0 || (house.resist > 0 && Math.random() < house.resist)) {
            const why = store.baseLockRemaining > 0 ? 'Base lock' : 'House guards';
            notifier.notify({ key: 'raid_repelled', priority: 1, text: `${why} stopped a raider!`, variant: 'success', icon: 'check' });
            lobbyBots.noteRaidOutcome(true);
            return null;
          }
          const target = store.raidTarget;
          return target ? store.removePedestalRelic(target.slotIndex) : null;
        },
        restoreToPlayerPedestal: (stolen) => {
          store.setPedestal(stolen.slotIndex, stolen.relicId, stolen.mutation);
        },
        awardRaidCoins: (coins) => {
          store.addCoins(coins);
        },
        onRaidStarted: (raiderName, stolen) => {
          if (stolen) {
            const relicName = RELIC_BY_ID[stolen.relicId]?.name ?? 'relic';
            audio.playRaidAlert();
            bus.emit('RAID_STARTED', { raiderName, relicName, slotIndex: stolen.slotIndex });
            notifier.notify({ key: 'raid_started', priority: 0, text: `${raiderName} stole your ${relicName}! Catch them!`, variant: 'danger', icon: 'star' });
          }
        },
        onRaidResolved: (defended, raiderName, stolenBack, coinBonus) => {
          bus.emit('RAID_RESOLVED', { defended, raiderName, stolenBack, coinBonus });
          if (defended) {
            audio.playFanfare();
            notifier.notify({ key: 'raid_resolved', priority: 1, text: stolenBack ? `Stole back from ${raiderName}! +${coinBonus} Coins` : `Raid stopped! +${coinBonus} Coins`, variant: 'gold', icon: 'check' });
          } else {
            notifier.notify({ key: 'raid_resolved', priority: 1, text: `${raiderName} escaped! Visit their base to steal it back!`, variant: 'info', icon: 'star' });
          }
        },
        onRareBotFind: (message) => {
          if (viewingMap || tutorialSystem.isActive() || board.busy || performance.now()<nextBotNotice) return;
          nextBotNotice = performance.now()+60000;
          notifier.notify({ key: 'bot_find', priority: 3, text: message, variant: 'info', icon: 'star' });
        },
      });
      coinPool.update(dt, player.position, petFollower.getCoinMagnetBonus(), activeZones);
      blackMarket.update(Date.now());
      lootSpawner.update(
        dt,
        player,
        () => wardenAI.triggerExternalAlert(),
        activeZones,
        petFollower.getCoinMagnetBonus(),
        !board.busy
      );
      if (viewingMap) return;

      tycoonSystem.update(dt, player);
      economySystem.update(dt);
      tutorialSystem.update(dt, player.position);
      if (board.route === 'builder' || ((trackedKey || board.target) && !store.heldLoot)) tutorialSystem.group.visible = false;

      // C6: single focused interactable (relics + hub kiosks), hold-to-steal.
      const ist = interactions.update(dt, {
        x: player.position.x,
        y: player.position.y,
        z: player.position.z,
        yaw: player.getYaw(),
        held: Boolean(snap.interactHeld),
        pressed: snap.interactPressed,
        blocked: player.isRespawning() || player.isStunned() || !player.isGrounded() || modalManager.isOpen(),
      });
      nearestInteractable = ist.focusId ? hubById.get(ist.focusId) ?? null : null;
      interactPrompt.update(ist, input.isTouchMode());
      hud.setContextPrompt(null);
      if (ist.focusId && !ist.locked) {
        const isRelic = ist.focusId.startsWith('relic_');
        const pct = ist.progress > 0 ? ` ${Math.round(ist.progress * 100)}%` : '';
        mobileControls.setInteractVisible(true, isRelic ? `STEAL${pct}` : ist.focusId.startsWith('buy_') ? 'BUY' : 'USE', ist.progress);
      } else {
        mobileControls.setInteractVisible(false);
      }

      const activeGadget = store.getActiveGadget();
      mobileControls.setGadgetState(
        activeGadget ? activeGadget.toUpperCase() : 'NONE',
        Boolean(activeGadget),
        store.gadgetCooldownRemaining,
        store.gadgetCooldownDuration
      );
      const dashCap = store.state.dashCharges ?? 0;
      mobileControls.setDashState(dashSystem.ready(), dashCap, dashSystem.charges - Math.floor(dashSystem.charges));

    },
    onInterpolate: (alpha) => {
      player.applyRenderInterpolation(alpha);
      if (!viewingMap) {
        const p = player.group.position;
        if (attempt?.bossActive) {
          const center=attempt.positions[attempt.arena]!;
          engine.setCameraTarget(center.x,center.y,center.z);
        } else engine.setCameraTarget(p.x, p.y, p.z, false, player.velocity.x, player.velocity.z);
      }
      // Camera squeezed against a wall: hide the avatar rather than render its insides.
      player.group.visible = viewingMap || engine.getCameraFollowDistance() > 1.5;
    },
    onVisualUpdate: (visualDt, time) => {
      const focus = player.group.position;
      sceneryFocus.set(focus.x, focus.y + 1.15, focus.z, viewingMap ? 0 : 1);
      animateEntrances(time,mapZone);
      if (attempt) {
        updateOcean(time);
        engine.updateZoneLighting(attempt.job.id,visualDt);
        pier?.update(attempt,time,focus);
        jobHud.update(attempt,input.isTouchMode());
        audio.update(visualDt,false,focus.z);
        particlePool.update(visualDt,engine.camera.position);
        const surface=attempt.colliders.find(c=>c.enabled && focus.x>=c.minX && focus.x<=c.maxX &&
          focus.z>=c.minZ && focus.z<=c.maxZ && focus.y>=c.maxY-.1);
        blobShadowCount=0;
        if(surface) pushBlobShadow(focus.x,surface.maxY+.14,focus.z,.5);
        blobShadows.update(!!surface,blobShadowEntries,blobShadowCount);
        return;
      }
      const needsPaintedRoute = !advanced.guide.enabled && !trackedKey && tutorialSystem.getStep() === 'grab_gold_bar';
      plaza.update(time, viewingMap || needsPaintedRoute);
      updateOcean(time);
      animateKeys(time);
      animateGallery(time);
      animateSites(time,viewingMap);
      renderRoute();
      const zoneId: ZoneLightId = resolveZoneAtPoint(assets.level.zoneBounds, player.position);
      engine.updateZoneLighting(zoneId, visualDt);

      hud.tickVisual(visualDt);
      houseTower.update(visualDt);
      securityVisuals.update(visualDt, engine.camera.position, cameraCourse, focus);
      petFollower.group.visible = !cameraCourse && !viewingMap;
      hud.setMarketCountdown(formatCountdownMmSs(blackMarket.getRemainingMs()));
      const activeRaid = lobbyBots.getActiveRaidTarget();
      if (eventButton.hidden === events.active) eventButton.hidden = !events.active;
      if (events.active) {
        const text = (events.pinned ? '✓ ' : '')+events.info.name+' · '+events.seconds+'s · +'+events.info.reward;
        if (eventButton.lastElementChild!.textContent!==text) eventButton.lastElementChild!.textContent=text;
        if (eventButton.getAttribute('aria-pressed') !== String(events.pinned)) {
          eventButton.setAttribute('aria-pressed', String(events.pinned));
        }
        const title = events.pinned?'Stop tracking':'Track '+events.info.name+' · '+events.objective;
        if (eventButton.title !== title) eventButton.title = title;
      }
      const jobTarget=board.target;
      hudRoot.classList.toggle('seeking-stash',board.searching);
      hudRoot.classList.toggle('seal-run',board.bossActive);
      const course=vaults.currentCourse();
      const action = interactions.state;
      if (board.pulse) {
        hud.setObjectiveOverride({label:ATTACKS[board.seal]!.name, progress:board.pulse.remaining/ATTACKS[board.seal]!.windup,
          text:board.pulse.remaining.toFixed(1)+'s'});
      } else if (input.isTouchMode() && action.focusId && !action.completedId) {
        // The touch layout has no desktop F prompt. Name the target and explain locked loot.
        const button = action.focusId.startsWith('relic_') ? 'Steal' : action.focusId.startsWith('buy_') ? 'Buy' : 'Use';
        hud.setObjectiveOverride({
          label: action.label.replace(/^Locked · |^Steal · /, ''),
          text: action.locked ? 'Locked' : (action.holdTime ? 'Hold ' : 'Tap ') + button,
          progress: action.progress,
        });
      } else if (course) {
        const piece=pieceIndexAt(course,focus.x,focus.y,focus.z);
        const here=course.pieces[piece]!;
        const {level,par} = courseRank(course.id);
        const next = course.pieces[piece+1];
        const best = store.state.collection.records[course.id];
        const tip = !vaults.runTime ? course.name :
          here.kind==='cage' ? (store.heldLoot?'Exit or use vent':input.isTouchMode()?'Hold Steal':'Hold F to crack') :
          here.kind==='exit' ? 'Leave the vault' : here.kind==='crumble' ? 'Jump now!' :
          next?.kind==='ledge' ? 'Hold jump to climb' : next?.kind==='moving' ? 'Time the landing' :
          next?.kind==='crumble' ? 'Orange tiles fall' : next?.kind==='beam' && course.hazards.length ? 'Wait for laser off' : 'Jump at the edge';
        hud.setObjectiveOverride({label:'Lv '+level+' · '+tip, progress:piece/(course.pieces.length-1),
          text:!vaults.runTime ? (best?'Best '+best.toFixed(1)+'s':'Gold '+par+'s') :
            vaults.assisted ? 'Assist' : Math.floor(vaults.runTime)+'/'+par+'s'});
      } else if (board.alarmWarning) {
        hud.setObjectiveOverride({label:board.alarmWarning, progress:1-board.cooldown/7, text:'Alarm'});
      } else if (events.target) {
        const d = Math.hypot(player.position.x-events.target.x,player.position.z-events.target.z);
        hud.setObjectiveOverride({label:events.objective,progress:events.progress,text:Math.ceil(d)+'m'});
      } else if (board.searching) {
        const site = board.clue;
        const d = site ? Math.hypot(player.position.x-site.x,player.position.z-site.z) : Infinity;
        const temperature = d<6 ? 3 : d<12 ? 2 : d<24 ? 1 : 0;
        hud.setObjectiveOverride({ label:site?.hint ?? 'New chests at midnight UTC',
          progress:temperature/3, text:site ? ['Cold','Cool','Warm','Hot'][temperature]! : '2/2' });
      } else if (jobTarget) {
        const d = Math.hypot(player.position.x-jobTarget.x,player.position.z-jobTarget.z);
        if (board.bossActive) {
          hud.setObjectiveOverride({ label:jobTarget.name+' · '+(board.seal+1)+'/3',
            progress:board.seconds/BOSS_SECONDS, text:Math.ceil(board.seconds)+'s' });
        } else {
          const name = board.carrying ? jobTarget.name+' · '+board.payout+'c' : jobTarget===DROP?'Donate spare relic':jobTarget.name;
          hud.setObjectiveOverride({ label:name, progress:Math.max(0,1-d/100), text:Math.round(d)+'m' });
        }
      } else if (board.route === 'builder') {
        const target = jobs(board.state.week)[0].goal;
        hud.setObjectiveOverride({ label: store.heldLoot ? 'Return to the marked pedestal' : 'Steal the marked relic',
          progress:board.state.deposits/target, text:board.state.deposits+'/'+target });
      } else if (activeRaid) {
        const rx = activeRaid.position.x - player.group.position.x;
        const rz = activeRaid.position.z - player.group.position.z;
        const distM = Math.round(Math.hypot(rx, rz));
        hud.setObjectiveOverride({
          label: activeRaid.stolenAtBase ? `Steal back at ${activeRaid.raiderName}!` : `Stop ${activeRaid.raiderName}!`,
          progress: 1,
          text: `${distM}m`,
        });
      } else if (trackedKey && !store.heldLoot) {
        const key = SUN_KEYS.find(k => k.id === trackedKey)!;
        const distance = Math.hypot(key.x - player.position.x, key.z - player.position.z);
        const crossing = trackedKey === 'z3' && patrolCrossing(player.position, wardenAI.position);
        hud.setObjectiveOverride({
          label: advanced.guideDirector.mode === 'chased' ? 'Escape the chase!' :
            crossing ? 'Let the Warden pass' : 'Sun Key · ' + key.name,
          progress: store.state.sunKeys.length / SUN_KEYS.length,
          text: advanced.guideDirector.mode === 'chased' ? 'RUN' : Math.round(distance) + 'm',
        });
      } else {
        hud.setObjectiveOverride(tutorialSystem.getObjectiveDisplay());
      }
      hud.updateMinimap(player.group.position.x, player.group.position.z, !!store.heldLoot,
        board.busy || jobTarget === DROP ? jobTarget : events.target);
      arenaDecor.update(visualDt, activeZones);
      const nearestRelicPos = petFollower.getJumpBonus() >= 0 && petFollower.getDebugState().some((p) => p.petId === 'spark_drone')
        ? lootSpawner.getNearestActiveRelicPosition(player.position, radarRelicTmp)
        : null;
      petFollower.update(visualDt, player.group.position, player.getYaw(), nearestRelicPos);
      particlePool.update(visualDt, engine.camera.position);
      audio.update(visualDt, viewingMap, player.position.z);
      const nearAlarmVault = !viewingMap && security.defs.some(
        (d) =>
          security.level(d.courseId) >= 2 &&
          (vaults.currentCourse()?.id === d.courseId || Math.hypot(d.cam.x - player.position.x, d.cam.z - player.position.z) < 35)
      );
      audio.updateSecuritySiren(visualDt, nearAlarmVault);

      engine.camera.updateMatrixWorld();
      const compassTarget = advanced.guideDirector.lastTarget ?? pickGuideTarget();
      locatorCompass.update({
        camera: engine.camera,
        target: compassTarget,
        playerPos: player.position,
        hidden: !!cameraCourse || viewingMap || modalManager.isOpen() || notifyLog.isOpen() || !compassTarget,
        touch: input.isTouchMode(),
        carrying: board.carrying || !!store.heldLoot,
        promptVisible: interactPrompt.isVisible(),
        locatorRemaining: advanced.guideDirector.locatorRemaining,
      });
      mobileControls.setLocateState(advanced.guideDirector.locatorRemaining, LOCATOR_SHOW_SEC);

      const useBlobShadows = !engine.isShadowsEnabled();
      if (useBlobShadows) {
        blobShadowCount = 0;
        pushBlobShadow(player.group.position.x, Math.max(0, player.position.y), player.group.position.z, 0.55);
        pushBlobShadow(wardenAI.position.x, Math.max(0, wardenAI.position.y), wardenAI.position.z, 0.72);
        petFollower.forEachPetPosition((x, _y, z) => {
          pushBlobShadow(x, Math.max(0, player.position.y), z, 0.34);
        });
        lobbyBots.forEachBotPosition((x, y, z) => {
          pushBlobShadow(x, y, z, 0.52);
        });
        lootSpawner.forEachActiveSlot((x, y, z) => {
          pushBlobShadow(x, y, z, 0.42);
        });
        blobShadows.update(true, blobShadowEntries, blobShadowCount);
      } else {
        blobShadows.update(false, blobShadowEntries, 0);
      }

      // Build floating world pad & bot labels (pooled slots -> zero GC allocations per frame)
      activeWorldLabels.length = 0;
      let wlIdx = 0;
      const pushLabel = (
        kind: 'pad' | 'nametag',
        text: string,
        color: string,
        pos: THREE.Vector3,
        yOffset: number,
        priceText?: string,
        progress?: number,
        affordable?: boolean,
        isVip?: boolean
      ) => {
        if (wlIdx >= worldLabelPool.length) return;
        const slot = worldLabelPool[wlIdx++]!;
        slot.kind = kind;
        slot.text = text;
        slot.color = color;
        slot.position.copy(pos);
        slot.yOffset = yOffset;
        slot.priceText = priceText;
        slot.progress = progress;
        slot.affordable = affordable;
        slot.isVip = isVip;
        activeWorldLabels.push(slot);
      };

      for (const pad of tycoonSystem.getVisiblePads()) {
        pushLabel('pad', pad.label, pad.affordable ? '#3ddc5f' : '#2f80ff', pad.position, 1.15, formatCash(pad.cost), pad.progress, pad.affordable, false);
      }
      for (const botLabel of lobbyBots.getBotLabels()) {
        if (wlIdx >= 18) break;
        pushLabel('nametag', botLabel.text, botLabel.isVip ? '#ffc531' : '#ffffff', botLabel.position, botLabel.yOffset, undefined, undefined, undefined, botLabel.isVip);
      }

      const bmKiosk = assets.level.hubInteractables.find((i) => i.kind === 'black_market');
      if (bmKiosk) {
        pushLabel('pad', 'Black Market', '#a855f7', bmKiosk.position, 2.6, formatCountdownMmSs(blackMarket.getRemainingMs()), 1, true, false);
      }
      const shoeStall = assets.level.hubInteractables.find((i) => i.kind === 'shoe_shop');
      if (shoeStall) {
        const sLv = store.state.speedLevel ?? 0;
        const sCost = getSpeedUpgradeCost(sLv);
        const sPrice = sLv >= MAX_SPEED_LEVEL ? 'MAXED' : formatCash(sCost);
        pushLabel('pad', `Shoe Shop Lv.${sLv}`, '#38bdf8', shoeStall.position, 2.8, sPrice, sLv < MAX_SPEED_LEVEL && store.state.cash >= sCost ? 1 : 0.25, sLv < MAX_SPEED_LEVEL && store.state.cash >= sCost, false);
      }
      const auraStall = assets.level.hubInteractables.find((i) => i.kind === 'aura_shop');
      if (auraStall) {
        pushLabel('pad', 'Aura Shop', '#a855f7', auraStall.position, 2.8, `${store.state.coins} Coins`, 1, false, false);
      }
      for (const job of ISLAND_JOBS) {
        const [x,z]=job.entrance;
        if (!viewingMap && !store.heldLoot && !board.busy && Math.hypot(focus.x-x,focus.z-z)<18) {
          radarRelicTmp.set(x,0,z);
          pushLabel('pad',job.title,'#087f89',radarRelicTmp,3,'Solo heist',1,false,false);
        }
      }
      // Zone entrance biome signs (A8, shown when within ~28m)
      const zoneSigns: Array<{ x: number; y: number; z: number; title: string; tier: string; color: string }> = [
        { x: -60, y: 4.5, z: 20, title: 'Zone 1 · Gold Bank', tier: 'Tier 1', color: '#df8d16' },
        { x: -78, y: 4.7, z: -16, title: 'Zone 2 · Laser Hall', tier: 'Tier 2 · Common–Rare', color: '#148fce' },
        { x: 0, y: 5.0, z: -30, title: 'Zone 3 · Deep Vault', tier: 'Tier 3 · Epic+', color: '#8d43da' },
      ];
      for (const zs of zoneSigns) {
        const signDistance = Math.hypot(player.position.x - zs.x, player.position.z - zs.z);
        if (signDistance >= 12 && signDistance <= 28 && !store.heldLoot) {
          radarRelicTmp.set(zs.x, zs.y, zs.z);
          pushLabel('nametag', `${zs.title} (${zs.tier})`, zs.color, radarRelicTmp, 0, undefined, undefined, undefined, true);
        }
      }

      hud.setNightCycleState(advanced.getCycle());

      floatingText.update(visualDt, engine.camera, activeWorldLabels, player.group.position);
    },
  });

  progress(100, 'Home Plaza is ready');
  requestAnimationFrame(() => {
    loadingOverlay.remove();
    sdk.loadingStop();
    sdk.gameplayStart();
  });

  // Expose read-only telemetry for automated QA verification
  (window as unknown as Record<string, unknown>).__STEAL_DASH_DEBUG__ = {
    getInteractState: () => ({ ...interactions.state }),
    getRelicSlots: () =>
      lootSpawner.getRelicSlots().map((s) => ({ index: s.index, zone: s.zone, active: s.active, x: s.position.x, y: s.position.y, z: s.position.z, rarity: s.relic?.rarity ?? null })),
    getHeldLoot: () => store.heldLoot,
    // QA-only teleport (dev builds or ?debug).
    teleport:
      import.meta.env.DEV || new URLSearchParams(location.search).has('debug')
        ? (x: number, y: number, z: number) => {
            player.position.set(x, y, z);
            player.group.position.set(x, y, z);
            player.velocity.set(0, 0, 0);
          }
        : undefined,
    getMetrics: () => engine.getMetrics(),
    /** V4 QA: camera yaw, house tower + vault security state. */
    setCameraYaw: (yaw: number) => engine.setCameraYaw(yaw),
    /** QA: open a modal by name for screenshot audits. */
    qaOpen: (name: string) => {
      const m: Record<string, () => void> = {
        shop: () => modalManager.openShopModal('gadgets'),
        pets: () => modalManager.openPetIndexModal(),
        quests: () => modalManager.openQuestsModal(),
        collection: () => modalManager.openCollectionBookModal(),
        daily: () => modalManager.openDailyChestModal(),
        market: () => modalManager.openBlackMarketModal(marketHandlers),
        rebirth: () => modalManager.openRebirthModal(),
        shoes: () => modalManager.openShoeShopModal(),
        settings: () => modalManager.openSettingsModal(toggleMute, toggleQuality, toggleReduceFlashing, settingsExtraHandlers),
        house: () => openHouse(),
        egg: () => modalManager.openEggModal('common'),
      };
      m[name]?.();
    },
    getGuideDebug: () => {
      const t = pickGuideTarget();
      return { enabled: advanced.guide.enabled, alpha: advanced.guideDirector.alpha, mode: advanced.guideDirector.mode, target: t ? { kind: t.kind, x: t.position.x, y: t.position.y, z: t.position.z } : null, arrows: advanced.guide.arrowCount, path: advanced.guide.currentPath.length, reached: advanced.guide.lastReached };
    },
    getHouseDebug: () => ({ loaded: houseTower.isLoaded(), collider: { ...houseTower.collider }, house: { ...(store.state.house ?? {}) } }),
    getSecurity: () => security.defs.map((d) => ({ id: d.courseId, level: security.level(d.courseId), sealed: security.isSealed(d.courseId) })),
    securityCrack: (courseId: string) => security.onCrack(courseId),
    /** C7: estimated draw calls by scene group (visible + in frustum, multi-material counted per group). */
    getDrawBreakdown: (depth = 1) => {
      const cam = engine.camera;
      cam.updateMatrixWorld();
      const fr = new THREE.Frustum().setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
      );
      const sphere = new THREE.Sphere();
      const out: Record<string, number> = {};
      const walk = (o: THREE.Object3D, path: string[]) => {
        if (!o.visible) return;
        const p = path.length < depth + 1 ? [...path, o.name || o.type] : path;
        const r = o as THREE.Mesh;
        if (r.isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine) {
          const inst = o as THREE.InstancedMesh;
          let draw = !(inst.isInstancedMesh && inst.count === 0);
          if (draw && o.frustumCulled) {
            if (inst.isInstancedMesh) {
              inst.computeBoundingSphere();
              sphere.copy(inst.boundingSphere!);
            } else {
              if (!r.geometry.boundingSphere) r.geometry.computeBoundingSphere();
              sphere.copy(r.geometry.boundingSphere!);
            }
            sphere.applyMatrix4(o.matrixWorld);
            draw = fr.intersectsSphere(sphere);
          }
          if (draw) {
            const key = p.slice(1).join('/') || 'scene';
            const n = Array.isArray(r.material) ? Math.max(1, r.geometry.groups.length) : 1;
            out[key] = (out[key] ?? 0) + n;
          }
        }
        for (const c of o.children) walk(c, p);
      };
      walk(engine.scene, []);
      return Object.entries(out).sort((a, b) => b[1] - a[1]);
    },
    getRenderInfo: () => engine.getRenderInfo(),
    getLightingDebug: () => engine.getLightingDebug(),
    getPlayerPos: () => ({ x: player.position.x, y: player.position.y, z: player.position.z }),
    getPlayerDebug: () => player.getDebugState(),
    getColliders: () => allColliders,
    advanced,
    getCash: () => store.state.cash,
    getCashPerSec: () => store.cashPerSec,
    getWardenState: () => wardenAI.getState(),
    pick: (x: number, y: number) => engine.debugPick(x, y),
    setShadows: (enabled: boolean) => engine.debugSetShadows(enabled),
    scene: () => engine.debugScene(),
    setCastShadow: (prefix: string, enabled: boolean) => engine.debugSetCastShadow(prefix, enabled),
    setVisible: (prefix: string, visible: boolean) => engine.debugSetVisible(prefix, visible),
    showToast: (msg: string, variant?: 'info' | 'success' | 'gold' | 'danger' | 'purple', priority: 0 | 1 | 2 | 3 = 1) =>
      notifier.notify({
        key: `debug_${msg}`,
        priority,
        text: msg,
        variant,
        icon: variant === 'gold' ? 'art-star' : variant === 'danger' ? 'art-alert' : variant === 'purple' ? 'art-gem' : 'art-check',
      }),
    notifier,
  };
}

function formatInteractLabel(node: InteractiveHubNode): string {
  if (node.kind === 'egg' && node.tier) {
    const egg = EGG_TIERS[node.tier];
    return `${egg.name} (${formatCash(egg.cost)})`;
  }
  if (node.kind === 'rebirth') return 'Rebirth Portal';
  if (node.kind === 'black_market') return 'Black Market Kiosk';
  if (node.kind === 'shoe_shop') return 'Shoe Shop (Speed Up)';
  if (node.kind === 'aura_shop') return 'Aura Shop (Coins)';
  if (node.kind === 'ad_2x') return ADS_ENABLED ? '2x Global Cash (Ad)' : `2x Global Cash (${BOOST_COIN_COST.cash} coins)`;
  return ADS_ENABLED ? 'VIP Ghost Cloak Trial (Ad)' : `Ghost Cloak Trial (${BOOST_COIN_COST.vip} coins)`;
}

void bootstrap().catch(error => {
  console.error('Could not load the game', error);
  const status = document.getElementById('loading-status');
  if (!status) return;
  status.textContent = 'Couldn’t load the islands. ';
  const retry = document.createElement('button');
  retry.className = 'sd-btn sd-btn--primary';
  retry.textContent = 'Try again';
  retry.onclick = () => location.reload();
  status.append(retry);
});
