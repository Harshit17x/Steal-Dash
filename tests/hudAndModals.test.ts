import { PETS } from '../src/data/petConfig';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { InputManager } from '../src/core/InputManager';
import { AdManager } from '../src/sdk/AdManager';
import { CrazyGamesService } from '../src/sdk/CrazyGamesService';
import { GameStore } from '../src/state/GameStore';
import { EconomySystem } from '../src/systems/EconomySystem';
import { FloatingText } from '../src/ui/FloatingText';
import { HudController } from '../src/ui/HudController';
import { MobileControls } from '../src/ui/MobileControls';
import { ModalManager } from '../src/ui/ModalManager';

describe('Phase 2 HUD, Modals & World UI', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders HUD left rail, objective chip, alert dots, warden vignette & held relic speed penalty', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const host = document.createElement('div');
    document.body.appendChild(host);

    const onOpenShop = vi.fn();
    const onOpenPets = vi.fn();
    const onOpenQuests = vi.fn();
    const onOpenRebirth = vi.fn();
    const onOpenSettings = vi.fn();

    let petBonus = 0, surplus = false;
    const hud = new HudController(host, store, bus, {
      petCarryBonus: () => petBonus,
      isSurplus: () => surplus,
      onOpenShop,
      onOpenPets,
      onOpenQuests,
      onOpenRebirth,
      onOpenSettings,
      onTriggerInteract: () => {},
    });

    const railBtns = host.querySelectorAll('.hud-rail-btn');
    expect(railBtns.length).toBe(2);
    hud.setObjectiveOverride({ label: 'Grab a relic in The Lobby', progress: 0.12, text: '0/1' });
    expect(host.querySelector('.hud-objective-chip')?.textContent).toContain('Grab a relic in The Lobby');
    hud.setObjectiveOverride(null);

    const economy = new EconomySystem(store, bus);
    economy.setPetIncomeBonusProvider(() => 0.08);
    store.state.pedestals.push({slotIndex:0, relicId:'gold_bar', mutation:'normal'});
    economy.update(1);
    expect(host.querySelector('.hud-rate-val')?.textContent).toBe('+$12.96/s');
    store.removePedestalRelic(0);
    economy.update(1/60);
    hud.tickVisual(1/60);
    expect(host.querySelector('.hud-rate-val')?.textContent).toBe('+$0/s');

    // Holding a relic displays speed penalty & income preview
    store.heldLoot = {
      relicId: 'ruby_chalice',
      name: 'Ruby Chalice',
      rarity: 'epic',
      mutation: 'normal',
      weight: 0.44,
      effectiveCashPerSec: 320,
      meshName: 'relic_ruby_chalice',
    };
    store.wardenState = 'CHASE';
    store.notify();

    expect(host.querySelector('.hud-loot-card')?.classList.contains('hidden')).toBe(false);
    expect(host.querySelector('.hud-loot-meta')?.textContent).toContain('−44% speed');
    petBonus = 0.5;
    surplus = true;
    store.carryStack.push({...store.heldLoot, weight:0.12});
    store.notify();
    expect(host.querySelector('.hud-loot-meta')?.textContent).toContain('−28% speed');
    expect(host.querySelector('.hud-loot-hint')?.textContent).toContain('Donate');
    expect(host.querySelector('.hud-loot-meta')?.textContent).not.toContain('when placed');
    expect(host.querySelector('.hud-warden-vignette')?.classList.contains('hidden')).toBe(false);
    expect(host.querySelector('.hud-warden-alert')?.classList.contains('hidden')).toBe(false);

    // Affordability & claimable quests light up the consolidated More bag dot
    store.addCash(1000);
    expect(host.querySelector('.hud-rail-btn--more .hud-rail-dot')?.classList.contains('hidden')).toBe(false);
    hud.setQuestDot(true);
    expect(host.querySelector('.hud-rail-btn--more .hud-rail-dot')?.classList.contains('hidden')).toBe(false);

    (host.querySelector('.hud-settings-btn') as HTMLButtonElement).click();
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('opens/closes modals via shared Panel, supports Escape, Shop tabs, Pet silhouettes & Egg hatch skip', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const economy = new EconomySystem(store, bus);
    const sdk = new CrazyGamesService(bus);
    const adMgr = new AdManager(sdk, { setAdPaused: () => {} }, { setAdMute: () => {} }, bus);

    const openEvents: string[] = [];
    const closeEvents: string[] = [];
    bus.on('MODAL_OPENED', ({ modalId }) => openEvents.push(modalId));
    bus.on('MODAL_CLOSED', ({ modalId }) => closeEvents.push(modalId));

    const host = document.createElement('div');
    document.body.appendChild(host);
    const modals = new ModalManager(host, store, economy, adMgr, bus);

    const track = vi.fn();
    modals.openHunt(null, track);
    expect(host.querySelectorAll('.hunt-route')).toHaveLength(4);
    host.querySelector<HTMLButtonElement>('.hunt-route button')!.click();
    expect(track).toHaveBeenCalledWith('hub');
    expect(modals.isOpen()).toBe(false);
    openEvents.length = closeEvents.length = 0;

    // Shop tabs
    modals.openShopModal('gadgets');
    const wallet = host.querySelectorAll('.shop-wallet b');
    expect(wallet).toHaveLength(3);
    store.addDiamonds(6);
    expect(wallet[2]?.textContent).toBe('6');
    expect(modals.isOpen()).toBe(true);
    expect(openEvents).toEqual(['shop']);
    expect(host.querySelectorAll('.modal-tab').length).toBe(3);

    const boostsTab = Array.from(host.querySelectorAll('.modal-tab')).find((el) =>
      el.textContent?.includes('Boosts')
    ) as HTMLButtonElement;
    boostsTab.click();
    expect(host.textContent).toContain('2× Cash Multiplier');

    // Escape closes modal
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    expect(modals.isOpen()).toBe(false);
    expect(closeEvents).toEqual(['shop']);

    // Pet Index shows silhouettes and equipped checkmark
    store.addPet('blocky_pup', false);
    modals.openPetIndexModal();
    expect(host.querySelectorAll('.is-silhouette').length).toBe(PETS.length - 1);
    expect(host.querySelectorAll('.pet-portrait')).toHaveLength(PETS.length);
    expect(host.querySelectorAll('.modal-tile-badge').length).toBe(1);

    for (const tier of ['common', 'rare', 'mythic'] as const) {
      modals.openEggModal(tier);
      expect(host.querySelector('.egg-preview .egg-portrait')).not.toBeNull();
      expect(host.querySelectorAll('.modal-item .pet-portrait')).toHaveLength(3);
    }
    // Egg hatch wobble + skip reveal
    store.addCash(500);
    modals.openEggModal('common');
    const hatchBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Hatch Vault Egg')
    ) as HTMLButtonElement;
    hatchBtn.click();
    expect(host.querySelector('.egg-visual.is-wobbling')).not.toBeNull();
    const skipBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Hold to Skip')
    ) as HTMLButtonElement;
    skipBtn.click();
    expect(host.querySelector('.egg-pet-reveal .pet-portrait')).not.toBeNull();
    modals.dispose();
  });

  it('resumes one-finger look without a jump when the first pinch finger lifts', () => {
    const host = document.createElement('div');
    const input = new InputManager();
    const mobile = new MobileControls(host, input);
    const look = host.querySelector('.mobile-look-zone')!;
    const finger = (name: string, pointerId: number, clientX: number) =>
      look.dispatchEvent(Object.assign(new Event(name), { pointerId, clientX, clientY: 222 }));
    finger('pointerdown', 1, 20);
    finger('pointerdown', 2, 80);
    finger('pointermove', 2, 120);
    expect(input.poll().cameraZoomDelta).toBeLessThan(0);
    finger('pointerup', 1, 20);
    finger('pointermove', 2, 122);
    expect(input.poll().cameraYawDelta).toBeCloseTo(-0.011);
    mobile.reset();
    finger('pointermove', 2, 225);
    expect(input.poll().cameraYawDelta).toBe(0);
  });

  it('updates MobileControls radial cooldown ring and FloatingText pad billboards/name tags', () => {
    const mobileHost = document.createElement('div');
    const input = new InputManager();
    const mobile = new MobileControls(mobileHost, input);
    mobile.setGadgetState('DASH', true, 2, 4);
    const ring = mobileHost.querySelector('.mobile-gadget-ring-prog') as SVGCircleElement;
    expect(parseFloat(ring.style.strokeDashoffset)).toBeGreaterThan(0);

    const bus = new EventBus();
    const floatHost = document.createElement('div');
    const floating = new FloatingText(floatHost, bus);
    const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    cam.position.set(0, 6, 12);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();

    bus.emit('FLOATING_TEXT_REQUEST', {
      text: '+$250',
      color: '#3ddc5f',
      position: { x: 0, y: 1, z: 0 },
    });

    floating.update(0.1, cam, [
      {
        kind: 'pad',
        text: 'Pedestal #2',
        priceText: '$100',
        progress: 1,
        affordable: true,
        color: '#3ddc5f',
        position: new THREE.Vector3(0, 0, 0),
      },
      {
        kind: 'nametag',
        text: 'VaultKing_VIP',
        isVip: true,
        color: '#ffc531',
        position: new THREE.Vector3(1, 0, 0),
      },
    ]);

    const padEl = floatHost.querySelector('.world-pad-billboard') as HTMLDivElement;
    expect(padEl.classList.contains('is-affordable')).toBe(true);
    expect(padEl.textContent).toContain('Pedestal #2');

    const vipTag = floatHost.querySelector('.world-nametag--vip') as HTMLDivElement;
    expect(vipTag.textContent).toContain('VaultKing_VIP');
  });
});
