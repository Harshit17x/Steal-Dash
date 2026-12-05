import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { AdManager } from '../src/sdk/AdManager';
import { CrazyGamesService } from '../src/sdk/CrazyGamesService';
import { GameStore } from '../src/state/GameStore';
import { EconomySystem } from '../src/systems/EconomySystem';
import { HudController } from '../src/ui/HudController';
import { ModalManager } from '../src/ui/ModalManager';

describe('Phase 7: UI Polish, Volume Sliders, Purchase/Shake Feedback & Responsive Rules', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders 5 round left-rail buttons (Shop, Pets, Book, Market, Settings) and sub-currencies', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    store.addCoins(42);
    store.addDiamonds(3);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const onOpenMarket = vi.fn();

    new HudController(host, store, bus, {
      onOpenShop: () => {},
      onOpenPets: () => {},
      onOpenQuests: () => {},
      onOpenRebirth: () => {},
      onOpenSettings: () => {},
      onOpenMarket,
      onTriggerInteract: () => {},
    });

    const labels = Array.from(host.querySelectorAll('.hud-rail-btn .hud-rail-label')).map(
      (el) => el.textContent
    );
    expect(labels).toEqual(['Shop', 'Pets', 'Book', 'Market', 'Settings']);
    expect(host.querySelector('.hud-sub-currencies')?.textContent).toContain('Coins: 42 · Diamonds: 3');

    (host.querySelector('.hud-rail-btn--market') as HTMLButtonElement).click();
    expect(onOpenMarket).toHaveBeenCalledTimes(1);
  });

  it('shakes button & displays missing amount when cash is insufficient, and emits particles + float text on purchase', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const economy = new EconomySystem(store, bus);
    const sdk = new CrazyGamesService(bus);
    const adMgr = new AdManager(sdk, { setAdPaused: () => {} }, { setAdMute: () => {} }, bus);

    const particles: number[] = [];
    const floatTexts: string[] = [];
    bus.on('PARTICLE_BURST', ({ count }) => particles.push(count));
    bus.on('FLOATING_TEXT_REQUEST', ({ text }) => floatTexts.push(text));

    const host = document.createElement('div');
    document.body.appendChild(host);
    const modals = new ModalManager(host, store, economy, adMgr, bus);

    // 1. Attempt purchase with insufficient cash -> shake error + missing amount
    modals.openShopModal('gadgets');
    const firstBuy = host.querySelector('.modal-card-tile button') as HTMLButtonElement;
    firstBuy.click();
    expect(firstBuy.classList.contains('sd-btn--error-shake')).toBe(true);
    expect(firstBuy.textContent).toContain('Need $800!');
    vi.advanceTimersByTime(1200);
    expect(firstBuy.classList.contains('sd-btn--error-shake')).toBe(false);

    // 2. Grant cash & purchase -> emits particles + floating feedback
    store.addCash(1000);
    modals.openShopModal('gadgets');
    const buyNow = host.querySelector('.modal-card-tile button') as HTMLButtonElement;
    buyNow.click();
    expect(particles.length).toBeGreaterThan(0);
    expect(floatTexts.some((t) => t.includes('SONIC DASH'))).toBe(true);

    // 3. Settings modal renders SFX & Ambience volume sliders updating store
    modals.openSettingsModal(
      () => {},
      () => {}
    );
    const sliders = host.querySelectorAll('.sd-slider-input') as NodeListOf<HTMLInputElement>;
    expect(sliders.length).toBe(2);
    sliders[0]!.value = '40';
    sliders[0]!.dispatchEvent(new Event('input'));
    expect(store.state.settings.sfxVolume).toBeCloseTo(0.4);
    modals.dispose();
  });

  it('enforces 4px stroke, 6px depth, radius 20 cards, and >= 44px mobile tap targets in CSS', () => {
    const readCss = (rel: string) =>
      new TextDecoder('utf-8').decode(readFileSync(path.resolve(process.cwd(), rel)));

    const tokens = readCss('src/styles/tokens.css');
    const comps = readCss('src/styles/components.css');
    const hudCss = readCss('src/styles/hud.css');
    const modalsCss = readCss('src/styles/modals.css');

    expect(tokens).toContain('--radius-l: 20px;');
    expect(tokens).toContain('--stroke: 4px;');
    expect(tokens).toContain('--press-depth: 6px;');
    expect(comps).toContain('sd-btn--error-shake');
    expect(comps).toContain('sd-btn-click-bounce');
    expect(modalsCss).toContain('.is-legendary');
    expect(hudCss).not.toContain('width: 38px;');
    expect(hudCss).toContain('min-width: 44px;');
    expect(hudCss).toContain('min-height: 44px;');
  });
});
