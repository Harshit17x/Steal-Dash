import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../src/core/AudioManager';
import { EventBus } from '../src/core/EventBus';
import { AdManager } from '../src/sdk/AdManager';
import { CrazyGamesService } from '../src/sdk/CrazyGamesService';
import { GameStore } from '../src/state/GameStore';
import { EconomySystem } from '../src/systems/EconomySystem';
import { HudController } from '../src/ui/HudController';
import { ModalManager } from '../src/ui/ModalManager';

describe('V3 Phase 3: A6 Simplified HUD (<= 6 elements) & A10 Audio Cues', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('keeps always-visible primary HUD widgets <= 6 and updates Night timer chip', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const host = document.createElement('div');
    document.body.appendChild(host);

    const hud = new HudController(host, store, bus, {
      onOpenShop: () => {},
      onOpenPets: () => {},
      onOpenQuests: () => {},
      onOpenRebirth: () => {},
      onOpenSettings: () => {},
      onTriggerInteract: () => {},
    });

    const primary = host.querySelectorAll('.hud-primary-item:not(.hidden)');
    expect(primary.length).toBeLessThanOrEqual(6);
    expect(primary.length).toBe(6);

    hud.setNightCycleState({ phase: 'night', remaining: 65 });
    expect(host.querySelector('.hud-night-label')?.textContent).toBe('NIGHT 1:05');
    expect(host.querySelector('.hud-night-chip')?.classList.contains('is-night')).toBe(true);

    hud.setNightCycleState({ phase: 'day', remaining: 120 });
    expect(host.querySelector('.hud-night-label')?.textContent).toBe('DAY 2:00');
    expect(host.querySelector('.hud-night-chip')?.classList.contains('is-night')).toBe(false);
  });

  it('opens More drawer consolidating Shop, Shoes, Quests, Market, Daily, Leaderboard, Rebirth', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const economy = new EconomySystem(store, bus);
    const sdk = new CrazyGamesService(bus);
    const adMgr = new AdManager(sdk, { setAdPaused: () => {} }, { setAdMute: () => {} }, bus);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const modals = new ModalManager(host, store, economy, adMgr, bus);

    const onOpenShop = vi.fn();
    const onOpenMarket = vi.fn();
    modals.openMoreMenuModal({
      onOpenShop,
      onOpenShoes: () => {},
      onOpenQuests: () => {},
      onOpenMarket,
      onOpenDaily: () => {},
      onOpenLeaderboard: () => {},
      onOpenRebirth: () => {},
      questClaimableCount: 1,
    });

    const titles = Array.from(host.querySelectorAll('[data-more-item] .modal-tile-title')).map((e) => e.textContent);
    expect(titles.some((t) => t?.includes('Vault Shop'))).toBe(true);
    expect(titles.some((t) => t?.includes('Shoe Shop'))).toBe(true);
    expect(titles.some((t) => t?.includes('Book & Quests (!)'))).toBe(true);
    expect(titles.some((t) => t?.includes('Black Market'))).toBe(true);

    (host.querySelector('[data-more-item="market"] button') as HTMLButtonElement).click();
    expect(onOpenMarket).toHaveBeenCalledTimes(1);
    modals.dispose();
  });

  it('fires A10 audio hooks on LOOT_PICKED_UP, GUARD_ALERT, NIGHT_STARTED, and NIGHT_ENDED', () => {
    const bus = new EventBus();
    const audio = new AudioManager(bus);
    const popSpy = vi.spyOn(audio, 'playStealPop').mockImplementation(() => {});
    const guardSpy = vi.spyOn(audio, 'playGuardAlert').mockImplementation(() => {});
    const nightSpy = vi.spyOn(audio, 'playNightChime').mockImplementation(() => {});

    bus.emit('LOOT_PICKED_UP', {
      loot: {
        relicId: 'gold_bar',
        name: 'Gold Bar',
        rarity: 'common',
        mutation: 'normal',
        weight: 0.1,
        effectiveCashPerSec: 12,
        meshName: 'relic_gold_bar',
      },
      zone: 1,
      position: { x: -70, y: 1, z: 20 },
    });
    expect(popSpy).toHaveBeenCalledTimes(1);

    bus.emit('GUARD_ALERT', { guardId: 'g1', position: { x: -70, y: 0, z: 20 } });
    expect(guardSpy).toHaveBeenCalledTimes(1);

    bus.emit('NIGHT_STARTED', { remainingSeconds: 60 });
    expect(nightSpy).toHaveBeenCalledWith(true);

    bus.emit('NIGHT_ENDED', { remainingSeconds: 120 });
    expect(nightSpy).toHaveBeenCalledWith(false);
    audio.dispose();
  });
});
