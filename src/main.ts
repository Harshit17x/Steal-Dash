import './styles/tokens.css';
import './styles/components.css';
import './styles/loading.css';
import './styles/hud.css';
import './styles/modals.css';
import * as THREE from 'three';
import { injectIconSprite } from './ui/icons';
import { Toasts } from './ui/Toasts';
import { AudioManager } from './core/AudioManager';
import { EventBus } from './core/EventBus';
import { GameEngine, type ZoneLightId } from './core/GameEngine';
import { InputManager } from './core/InputManager';
import type { AABB } from './core/Physics';
import { MUTATIONS, RARITY_COLORS, RARITY_RANK, RELIC_BY_ID, isEpicOrHigher } from './data/lootConfig';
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
import { EconomySystem, formatVaultRemainingText } from './systems/EconomySystem';
import { getDailyChestStatus } from './systems/DailyChestSystem';
import { GadgetSystem } from './systems/GadgetSystem';
import { QuestSystem } from './systems/QuestSystem';
import { TutorialSystem } from './systems/TutorialSystem';
import { TycoonSystem } from './systems/TycoonSystem';
import { FloatingText, type WorldLabelItem } from './ui/FloatingText';
import { formatCash, HudController } from './ui/HudController';
import { MobileControls } from './ui/MobileControls';
import { ModalManager } from './ui/ModalManager';
import { TitleScreen } from './ui/TitleScreen';
import { ArenaDecor } from './world/ArenaDecor';
import { BlobShadowPool, type BlobShadowEntry } from './world/BlobShadowPool';
import { CoinPool } from './world/CoinPool';
import { HazardManager } from './world/HazardManager';
import {
  distanceToAABBXZ,
  LevelLoader,
  resolveZoneAtPoint,
  type InteractiveHubNode,
  type ZoneId,
} from './world/LevelLoader';
import { LootSpawner } from './world/LootSpawner';
import { ParticlePool } from './world/ParticlePool';
import { installAdvancedFeatures } from './advanced/AdvancedFeatures';
import { buildAdvancedAvoidPoints, buildHazardAvoidPoints } from './advanced/levelAvoid';
import {
  getNextPlotExpansion,
  TYCOON_PADS,
  getUnlockedPedestalIndices,
  isPadAvailable,
} from './data/tycoonConfig';
import { canEnterZone, zoneLockedLabel } from './data/zoneAccessConfig';
import { getCarryCapacity } from './advanced/carry/CarryStack';
import { getSpeedUpgradeCost, MAX_SPEED_LEVEL } from './data/speedConfig';
import type { GuideTarget } from './advanced/guide/GuideArrows';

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
  const loadingRunner = document.getElementById('loading-runner') as HTMLElement;
  const loadingTip = document.getElementById('loading-tip') as HTMLElement;
  const loadingStatus = document.getElementById('loading-status') as HTMLElement;

  const loadingTips = [
    'Heavier relics slow you down!',
    'Rainbow relics earn 10× cash!',
    "The Warden can't enter Home Plaza.",
  ];
  let tipIndex = 0;
  const tipTimer = window.setInterval(() => {
    tipIndex = (tipIndex + 1) % loadingTips.length;
    loadingTip.textContent = loadingTips[tipIndex]!;
  }, 2200);

  injectIconSprite();
  const toasts = new Toasts(hudRoot);

  const bus = new EventBus();
  const sdk = new CrazyGamesService(bus);
  await sdk.init();
  sdk.loadingStart();

  const store = new GameStore(bus);
  const saveManager = new SaveManager(store, bus);
  saveManager.setCloudAdapter(sdk.getCloudStorageAdapter());

  const audio = new AudioManager(bus);
  const input = new InputManager();
  const engine = new GameEngine(canvas, input, bus);
  const adManager = new AdManager(sdk, engine, audio, bus);

  let inTitleScreen = true;
  let touchDetected = false;
  const mobileControls = new MobileControls(mobileRoot, input);
  input.attach(canvas, () => {
    touchDetected = true;
    if (!inTitleScreen) mobileControls.show();
  });

  const floatingText = new FloatingText(floatingRoot, bus);
  const particlePool = new ParticlePool(bus);
  engine.scene.add(particlePool.mesh);

  const levelLoader = new LevelLoader();
  const assets = await levelLoader.loadAll((pct) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    loadingBarFill.style.width = `${clamped}%`;
    loadingPct.textContent = `${clamped}%`;
    loadingRunner.style.left = `${Math.max(4, Math.min(96, clamped))}%`;
    loadingStatus.textContent = clamped < 70 ? 'Loading Vault Arena...' : 'Preparing Characters & Relics...';
  });

  await saveManager.load();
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
  const allColliders: AABB[] = [...assets.level.staticColliders, ...crumbleColliders];
  engine.setStaticColliders(allColliders);

  wardenAI.init(assets.wardenParts, assets.level.wardenWaypoints, assets.paletteMaterial, assets.facesTexture);
  lootSpawner.init(
    assets.level.spawnsZ1,
    assets.level.spawnsZ2,
    assets.level.spawnsZ3,
    assets.relicGeometries,
    assets.paletteMaterial
  );
  tycoonSystem.init(
    assets.level.pads,
    assets.level.builds,
    assets.level.pedestals,
    assets.relicGeometries,
    assets.paletteMaterial
  );
  gadgetSystem.init(assets.level.grappleNodes);
  petFollower.init(assets.petGeometries, assets.paletteMaterial);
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

  questSystem.wireEvents();
  tutorialSystem.init({
    getGoldBarPosition: () => lootSpawner.getTutorialTargetPosition(),
    getPedestal1Position: () => tycoonSystem.getPedestalPosition(0),
    getPad2Position: () => tycoonSystem.getPadPosition('pad_ped2'),
    getLaserHallEntrancePosition: () => new THREE.Vector3(-78, 1.0, -16),
  });

  const activeZones: Record<ZoneId, boolean> = {
    hub: true,
    z1: true,
    z2: true,
    z3: true,
  };
  const syncRebirthGate = () => {
    const gate = assets.level.rebirthGate;
    if (!gate) return;
    const unlocked = store.state.rebirths >= gate.requiredRebirths;
    gate.collider.enabled = !unlocked;
    gate.mesh.visible = !unlocked;
  };
  syncRebirthGate();
  store.subscribe(syncRebirthGate);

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

  const marketHandlers = {
    onEggPurchased: (tier: EggTierId) => {
      modalManager.openEggModal(tier);
    },
    onVoucherPurchased: (relicId: string) => {
      const cfg = RELIC_BY_ID[relicId];
      if (!cfg) return;
      store.addCash(cfg.baseCashPerSec * 25);
      store.recordDiscoveredRelic(cfg.id, 'normal');
      toasts.show(`${cfg.name} Voucher! +${formatCash(cfg.baseCashPerSec * 25)}`, {
        variant: 'gold',
        icon: 'coin',
      });
    },
    onBoostPurchased: () => {
      economySystem.activate2xCashBoost(180);
      toasts.show('2× Cash Boost Active!', { variant: 'gold', icon: 'bolt' });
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
    } else if (nearestInteractable.kind === 'ad_2x') {
      void adManager.showRewarded('booth_2x_cash').then((ok) => {
        if (ok) economySystem.activate2xCashBoost(180);
      });
    } else if (nearestInteractable.kind === 'ad_vip') {
      void adManager.showRewarded('booth_vip_trial').then((ok) => {
        if (ok) gadgetSystem.activateVipTrial('cloak', 180);
      });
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
      toasts.show(`Daily Day ${streak}! +${formatCash(rewardCash)} claimed!`, {
        variant: 'gold',
        icon: 'gift',
      });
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
        onOpenShop: () => modalManager.openShopModal('gadgets'),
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
        marketLabel: `Refreshes ${formatCountdownMmSs(blackMarket.getRemainingMs())}`,
      }),
    onTriggerInteract: triggerNearbyInteract,
    onTriggerEmote: () => player.triggerEmote(),
  });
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

  bus.on('QUEST_UPDATED', ({ claimableCount }) => {
    hud.setQuestDot(claimableCount > 0);
  });
  bus.on('TUTORIAL_STEP_CHANGED', () => {
    hud.setObjectiveOverride(tutorialSystem.getObjectiveDisplay());
  });
  bus.on('GOLDEN_HOUR_CHANGED', ({ active }) => {
    engine.setSkyGoldenHour(active);
    if (active) {
      audio.playFanfare();
      toasts.show('GOLDEN HOUR! Sky turns gold — 2× Mutation Luck for 60s!', {
        variant: 'gold',
        icon: 'star',
      });
    }
  });

  let lastRaidToastAt = 0;
  lobbyBots.setOnRivalRaid(() => {
    if (inTitleScreen) return;
    const now = performance.now();
    if (now - lastRaidToastAt < 35_000) return;
    lastRaidToastAt = now;
    toasts.show('A rival raided a base!', { variant: 'info', icon: 'star' });
  });

  bus.on('PAD_PURCHASED', ({ padId }) => {
    toasts.show(`${padId.replace('pad_', '').toUpperCase()} unlocked!`, {
      variant: 'success',
      icon: 'check',
    });
  });
  bus.on('LOOT_PICKED_UP', ({ zone, position }) => {
    coinPool.spawnBurst(position, zone === 3 ? 12 : zone === 2 ? 7 : 4, 1, zone === 3 ? 0.01 : 0);
  });
  blackMarket.setOnLegendaryStocked((countdownLabel) => {
    toasts.show(`A LEGENDARY item is in the Black Market for ${countdownLabel}!`, {
      variant: 'gold',
      icon: 'star',
    });
  });
  coinPool.setOnDiamondFound(() => {
    toasts.show('Found a DIAMOND gem!', { variant: 'purple', icon: 'star' });
  });
  bus.on('RARE_LOOT_SPAWNED', ({ rarity, zone }) => {
    const zoneName = zone === 3 ? 'Deep Vault' : zone === 2 ? 'Laser Hall' : 'The Lobby';
    toasts.show(`A ${rarity.toUpperCase()} relic appeared in ${zoneName}!`, {
      variant: rarity === 'mythic' ? 'purple' : 'gold',
      icon: 'star',
    });
  });

  // Catch resolution: lasers/saws stun + drop relic in-place for 8s; Warden/Fall capture sends home (Save-Loot option)
  const handlePlayerHit = (
    reason: 'laser' | 'saw' | 'guard' | 'warden' | 'fall',
    hitOrigin?: { x: number; y: number; z: number } | null
  ) => {
    if (reason === 'laser' || reason === 'saw' || reason === 'guard') {
      const dx = hitOrigin ? player.position.x - hitOrigin.x : Math.sin(player.getYaw());
      const dz = hitOrigin ? player.position.z - hitOrigin.z : Math.cos(player.getYaw());
      const len = Math.hypot(dx, dz) || 1;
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
        toasts.show(`${what} ${dropped.name}${extra.length ? ` (+${extra.length} more)` : ''}! Grab it within 8s!`, {
          variant: 'info',
          icon: 'star',
        });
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

  // Offline earnings check (shown on Title Screen play card instead of a separate modal)
  const offline = economySystem.checkOfflineEarnings();
  let offlinePending = offline.amount;

  saveManager.startAutoSave();
  window.addEventListener('beforeunload', () => {
    void saveManager.save();
  });

  hudRoot.classList.add('hidden');
  floatingRoot.classList.add('hidden');
  engine.setTitleMode(true);
  engine.precompile();

  // Hide loading screen & notify CrazyGames SDK
  window.clearInterval(tipTimer);
  loadingOverlay.classList.add('hidden');
  sdk.loadingStop();

  const hasSave =
    store.state.totalCashEarned > 0 ||
    store.state.pedestals.length > 0 ||
    store.state.unlockedPads.length > 0 ||
    store.state.rebirths > 0;

  const offlineElapsedSec =
    store.state.lastSavedTimestamp > 0
      ? Math.max(0, Math.floor((Date.now() - store.state.lastSavedTimestamp) / 1000))
      : 0;
  const titleScreen = new TitleScreen(titleRoot, {
    offlineAmount: offlinePending,
    savedCash: store.state.cash,
    vaultStatusText: formatVaultRemainingText(store.getVaultCapHours(), offlineElapsedSec),
    hasSave,
    muted: store.state.settings.muted,
    onOpenSettings: () =>
      modalManager.openSettingsModal(toggleMute, toggleQuality, toggleReduceFlashing, settingsExtraHandlers),
    onToggleSound: () => toggleMute(),
    onPlay: async (doubleOffline) => {
      audio.unlock();
      if (offlinePending > 0) {
        let award = offlinePending;
        if (doubleOffline) {
          const ok = await adManager.showRewarded('offline_2x');
          if (ok) award *= 2;
        }
        offlinePending = 0;
        store.addCash(award);
        void saveManager.save();
        toasts.show(`Welcome back! +${formatCash(award)} claimed!`, {
          variant: 'gold',
          icon: 'coin',
        });
      }
      inTitleScreen = false;
      titleScreen.hide();
      hudRoot.classList.remove('hidden');
      floatingRoot.classList.remove('hidden');
      if (touchDetected) mobileControls.show();
      engine.setTitleMode(false);
      engine.setCameraYaw(assets.level.playerSpawnYaw);
      engine.setCameraTarget(player.position.x, player.position.y, player.position.z, true);
      if (tutorialSystem.isActive()) {
        lootSpawner.forceTutorialGoldBar();
        engine.startIntroSwoop(new THREE.Vector3(0, 22, -64), 2.0);
      } else if (getDailyChestStatus(store).canClaim) {
        toasts.show('Daily Chest ready to claim!', { variant: 'gold', icon: 'gift' });
      }
      analytics.startSession();
      sdk.gameplayStart();
    },
  });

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
    if (inTitleScreen || player.isRespawning()) return null;
    if (tutorialSystem.isActive()) {
      const t = tutorialSystem.getActiveTarget();
      return t ? { position: guideTargetPos.copy(t), color: 0xffd34d, kind: 'tutorial' } : null;
    }
    const unlocked = store.state.unlockedPads;
    if (store.heldLoot) {
      const pedIdx = getUnlockedPedestalIndices(unlocked, store.state.plotStage ?? 0);
      let best: THREE.Vector3 | null = null;
      let bestScore = Infinity;
      for (const i of pedIdx) {
        const p = tycoonSystem.getPedestalPosition(i);
        if (!p) continue;
        const occupied = store.state.pedestals.some((e) => e.slotIndex === i);
        const score = p.distanceTo(player.position) + (occupied ? 1000 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = p;
        }
      }
      return best ? { position: guideTargetPos.copy(best), color: 0x3ddc84, kind: 'home' } : null;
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
    { x: -38, y: 0, z: -4 },
    {
      x: (assets.level.safeZone.minX + assets.level.safeZone.maxX) / 2,
      y: 0,
      z: (assets.level.safeZone.minZ + assets.level.safeZone.maxZ) / 2,
    },
  ];
  tutorialSystem.setTrailVisible(false);

  // C6 interaction system + A4 StealPromptUI: one focused target, hold F (mobile USE / pad B) to steal.
  const interactions = new Interactions();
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
        if (!r) return 'Steal';
        const mut = slot.mutation !== 'normal' ? `${MUTATIONS[slot.mutation].label} ` : '';
        return `Steal · ${mut}${r.name}`;
      },
      color: () => (slot.relic ? RARITY_COLORS[slot.relic.rarity] : '#ffd34d'),
      holdTime: () => (slot.isTutorialTarget || !slot.relic ? 0.3 : HOLD_TIME_BY_RARITY[slot.relic.rarity]),
      canUse: () => lootSpawner.isSlotStealable(slot.index) && !player.isRespawning() && !player.isStunned(),
      locked: () => (zoneOpen(slot.zone) ? null : zoneLockedLabel(slot.zone)),
      onComplete: () => {
        lootSpawner.tryPickupSlot(slot.index);
      },
    });
  }
  bus.on('PLAYER_CAUGHT', () => interactions.cancel());

  // C2: live relic view for the rival planner (reuses objects; no per-frame allocs).
  const rivalSlotsCache = lootSpawner.getRelicSlots().map((s) => ({ zone: s.zone, x: 0, y: 0, z: 0, active: false, rarityRank: 0, src: s }));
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
  const advanced = installAdvancedFeatures({
    scene: engine.scene,
    bus,
    input,
    colliders: allColliders,
    avoid: buildAdvancedAvoidPoints(assets.level),
    isPaused: () => engine.isSimulationPaused(),
    highQuality: engine.renderer.shadowMap.enabled,
    getPlayer: () => player,
    getBotPositions: () => lobbyBots.getBotLabels().map((b) => b.position),
    getGuideTarget: pickGuideTarget,
    guideAvoid: buildHazardAvoidPoints(assets.level),
    guards: {
      slots: lootSpawner.getRelicSlots().map((s) => ({ zone: s.zone, x: s.position.x, y: s.position.y, z: s.position.z })),
      parts: assets.guardParts,
      material: assets.paletteMaterial,
      getPlayerView: () => ({
        x: player.position.x,
        y: player.position.y,
        z: player.position.z,
        carrying: store.heldLoot !== null,
        catchable: !inTitleScreen && !player.isRespawning() && !player.isStunned() && !player.isInvulnerable(),
        hidden: player.isCloaked(),
        topSpeed: player.getEffectiveSpeed(),
      }),
      isEnabled: () => !inTitleScreen && !tutorialSystem.isActive(),
      getDecoy: () => gadgetSystem.getActiveDecoyPosition(),
      onCatch: (g) => handlePlayerHit('guard', { x: g.x, y: g.y, z: g.z }),
      reduceFlashing: () => store.state.settings.reduceFlashing,
    },
    onNightFactor: (f) => {
      engine.setNightFactor(f);
      lootSpawner.nightBoost = f;
    },
    cyclePaused: () => inTitleScreen || tutorialSystem.isActive(),
    getSafePoints: () => guideSafePoints,
    getRivalSlots: () => rivalSlotView(),
    lod: [{ root: wardenAI.group, material: assets.paletteMaterial, farDist: 35 }],
    carry: {
      getStack: () => store.carryStack,
      getGeometry: (meshName) => assets.relicGeometries.get(meshName),
      material: assets.paletteMaterial,
      getYaw: () => player.getYaw(),
      isHidden: () => inTitleScreen || player.isRespawning(),
    },
    getExtraChaser: () => (wardenAI.getState() === 'CHASE' ? wardenAI.group.position : null),
  });

  lobbyBots.setPlanner(advanced.rivals);

  engine.start({
    onFixedTick: (dt, snap) => {
      store.carryCapacity = getCarryCapacity(store.state.unlockedPads); // C5
      if (!inTitleScreen) {
        if (Math.abs(snap.moveX) > 0.05 || Math.abs(snap.moveZ) > 0.05 || snap.jumpPressed) {
          engine.skipIntroSwoop();
          tutorialSystem.skipSwoop();
        }
        gadgetSystem.update(dt, player, snap.gadgetPressed);
      }
      player.update(dt, snap, engine.getCameraYaw(), allColliders);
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
      if (!inTitleScreen && hazardRes.hitReason && !player.isInvulnerable()) {
        handlePlayerHit(hazardRes.hitReason, hazardRes.hitOrigin);
      }

      const wardenCaught = wardenAI.update(
        dt,
        player,
        assets.level.safeZone,
        gadgetSystem.getActiveDecoyPosition(),
        !inTitleScreen && hazardRes.spotlightTriggered,
        assets.level.zoneBounds.z3
      );
      if (!inTitleScreen && wardenCaught && !player.isInvulnerable()) {
        handlePlayerHit('warden');
      }

      const botCountTarget =
        3 + (store.state.unlockedPads.length >= 3 ? 1 : 0) + (store.state.rebirths >= 1 || store.state.unlockedPads.length >= 8 ? 1 : 0);
      lobbyBots.setTargetBotCount(botCountTarget);
      const currentZone = resolveZoneAtPoint(assets.level.zoneBounds, player.position);
      analytics.trackZoneEntered(currentZone);
      lobbyBots.update(dt, {
        playerPos: player.position,
        playerZone: currentZone,
        zoneBounds: assets.level.zoneBounds,
        playerPedestalPos: tycoonSystem.getPedestalPosition(0) ?? new THREE.Vector3(0, 0.5, 33),
        hasPlayerRelics: () => store.state.pedestals.length > 0,
        stealFromPlayerPedestal: () => {
          const target = store.state.pedestals[store.state.pedestals.length - 1];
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
            toasts.show(`${raiderName} stole your ${relicName}! Catch them!`, {
              variant: 'purple',
              icon: 'star',
            });
          }
        },
        onRaidResolved: (defended, raiderName, stolenBack, coinBonus) => {
          bus.emit('RAID_RESOLVED', { defended, raiderName, stolenBack, coinBonus });
          if (defended) {
            audio.playFanfare();
            toasts.show(
              stolenBack ? `Stole back from ${raiderName}! +${coinBonus} Coins` : `Raid stopped! +${coinBonus} Coins`,
              { variant: 'gold', icon: 'check' }
            );
          } else {
            toasts.show(`${raiderName} escaped! Visit their base to steal it back!`, {
              variant: 'info',
              icon: 'star',
            });
          }
        },
        onRareBotFind: (message) => {
          if (!inTitleScreen) toasts.show(message, { variant: 'info', icon: 'star' });
        },
      });
      coinPool.update(dt, player.position, petFollower.getCoinMagnetBonus(), activeZones);
      blackMarket.update(Date.now());
      lootSpawner.update(
        dt,
        player,
        () => wardenAI.triggerExternalAlert(),
        activeZones,
        petFollower.getCoinMagnetBonus()
      );
      if (inTitleScreen) return;

      tycoonSystem.update(dt, player);
      economySystem.update(dt);
      tutorialSystem.update(dt, player.position);
      if (tutorialSystem.getStep() === 'buy_pad_2') {
        hud.setObjectiveOverride(tutorialSystem.getObjectiveDisplay());
      }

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
      if (ist.focusId) {
        const isRelic = ist.focusId.startsWith('relic_');
        const pct = ist.progress > 0 ? ` ${Math.round(ist.progress * 100)}%` : '';
        mobileControls.setInteractVisible(true, isRelic ? `STEAL${pct}` : 'USE', ist.progress);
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

    },
    onInterpolate: (alpha) => {
      player.applyRenderInterpolation(alpha);
      if (!inTitleScreen) {
        const p = player.group.position;
        engine.setCameraTarget(p.x, p.y, p.z, false, player.velocity.x, player.velocity.z);
      }
    },
    onVisualUpdate: (visualDt) => {
      const zoneId: ZoneLightId = resolveZoneAtPoint(assets.level.zoneBounds, player.position);
      engine.updateZoneLighting(zoneId, visualDt);

      if (assets.level.vaultBeacon) {
        assets.level.vaultBeacon.rotation.y += visualDt * 0.6;
      }

      hud.tickVisual(visualDt);
      hud.setMarketCountdown(formatCountdownMmSs(blackMarket.getRemainingMs()));
      const activeRaid = lobbyBots.getActiveRaidTarget();
      if (activeRaid) {
        const rx = activeRaid.position.x - player.group.position.x;
        const rz = activeRaid.position.z - player.group.position.z;
        const distM = Math.round(Math.hypot(rx, rz));
        hud.setObjectiveOverride({
          label: activeRaid.stolenAtBase ? `Steal back at ${activeRaid.raiderName}!` : `Stop ${activeRaid.raiderName}!`,
          progress: 1,
          text: `${distM}m`,
        });
      } else if (tutorialSystem.getStep() === 'done') {
        hud.setObjectiveOverride(null);
      }
      hud.updateMinimap(player.group.position.x, player.group.position.z, Boolean(store.heldLoot));
      arenaDecor.update(visualDt, activeZones);
      const nearestRelicPos = petFollower.getJumpBonus() >= 0 && petFollower.getDebugState().some((p) => p.petId === 'spark_drone')
        ? lootSpawner.getNearestActiveRelicPosition(player.position, radarRelicTmp)
        : null;
      petFollower.update(visualDt, player.group.position, player.getYaw(), nearestRelicPos);
      particlePool.update(visualDt, engine.camera.position);
      audio.update(visualDt, inTitleScreen, player.position.z);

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
      pushLabel('nametag', 'You', '#ffffff', player.group.position, 2.25, undefined, undefined, undefined, false);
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
      // Zone entrance biome signs (A8, shown when within ~28m)
      const zoneSigns: Array<{ x: number; y: number; z: number; title: string; tier: string; color: string }> = [
        { x: -60, y: 4.5, z: 20, title: 'Zone 1 · The Lobby', tier: 'Tier 1', color: '#2fd6ff' },
        { x: -78, y: 4.7, z: -16, title: 'Zone 2 · Laser Hall', tier: 'Tier 2 · Common–Rare', color: '#ff3d9a' },
        { x: 0, y: 5.0, z: -30, title: 'Zone 3 · Deep Vault', tier: 'Tier 3 · Epic+', color: '#ffc531' },
      ];
      for (const zs of zoneSigns) {
        if (Math.hypot(player.position.x - zs.x, player.position.z - zs.z) <= 28) {
          radarRelicTmp.set(zs.x, zs.y, zs.z);
          pushLabel('nametag', `${zs.title} (${zs.tier})`, zs.color, radarRelicTmp, 0, undefined, undefined, undefined, true);
        }
      }

      hud.setNightCycleState(advanced.getCycle());

      floatingText.update(visualDt, engine.camera, activeWorldLabels);
    },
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
    showToast: (msg: string, variant?: 'info' | 'success' | 'gold' | 'danger' | 'purple') =>
      toasts.show(msg, {
        variant,
        icon: variant === 'gold' ? 'art-star' : variant === 'danger' ? 'art-alert' : variant === 'purple' ? 'art-gem' : 'art-check',
      }),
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
  if (node.kind === 'ad_2x') return '2x Global Cash (Ad)';
  return 'VIP Ghost Cloak Trial (Ad)';
}

void bootstrap();
