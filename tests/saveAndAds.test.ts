import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { EconomySystem } from '../src/systems/EconomySystem';
import { AdManager } from '../src/sdk/AdManager';
import { CrazyGamesService } from '../src/sdk/CrazyGamesService';
import { createDefaultSaveData, GameStore } from '../src/state/GameStore';
import { pickNewerSave, sanitizeSaveData, SaveManager } from '../src/state/SaveManager';

describe('SaveManager persistence & cloud reconciliation', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      get length() {
        return store.size;
      },
    });
  });

  it('round-trips PlayerSaveData through localStorage and picks newer cloud save', async () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const saveMgr = new SaveManager(store, bus);

    store.addCash(1234);
    store.unlockPad('pad_ped2');
    await saveMgr.save(1000);

    const cloudSnapshot = {
      ...createDefaultSaveData(2000),
      cash: 9999,
      totalCashEarned: 9999,
    };

    saveMgr.setCloudAdapter({
      getItem: async () => JSON.stringify(cloudSnapshot),
      setItem: async () => {},
    });

    const loaded = await saveMgr.load();
    expect(loaded.cash).toBe(9999);
    expect(pickNewerSave(createDefaultSaveData(500), cloudSnapshot).cash).toBe(9999);
  });

  it('keeps the original earning interval through title settings, reloads and a single Play claim', async () => {
    const start = 1_000_000;
    const bus = new EventBus();
    const save = createDefaultSaveData(start);
    save.pedestals = [{ slotIndex: 0, relicId: 'gold_bar', mutation: 'normal' }];
    const store = new GameStore(bus, save);
    const manager = new SaveManager(store, bus);
    const economy = new EconomySystem(store, bus);
    const at = start + 3600_000;
    const expected = economy.checkOfflineEarnings(at).amount;
    expect(expected).toBeGreaterThan(0);
    manager.setTitleMode(true);
    store.setMuted(true);
    await manager.save(at);
    const updated = await manager.load();
    expect(updated.settings.muted).toBe(true);
    expect(updated.lastSavedTimestamp).toBe(at);
    expect(economy.checkOfflineEarnings(at).amount).toBe(expected);
    await manager.save(at + 1000);
    await manager.load();
    const grant = economy.checkOfflineEarnings(at + 2000).amount;
    expect(grant).toBeGreaterThanOrEqual(expected);
    store.addCash(grant);
    manager.setTitleMode(false);
    await manager.save(at + 2000);
    const claimed = await manager.load();
    expect(claimed.cash).toBe(grant);
    expect(economy.checkOfflineEarnings(at + 2000).amount).toBe(0);
  });

  it('sanitizes malformed save data safely', () => {
    const clean = sanitizeSaveData({ cash: -50, settings: { quality: 'ultra', muted: 1 } });
    expect(clean.cash).toBe(0);
    expect(clean.settings.muted).toBe(true);
    expect(['low', 'high']).toContain(clean.settings.quality);
  });
});

describe('AdManager mute/pause safety guards & Save-Loot cooldown', () => {
  it('pauses engine and mutes audio on adStarted and restores both on adError', async () => {
    const bus = new EventBus();
    const sdk = new CrazyGamesService(bus);
    vi.spyOn(sdk, 'requestAd').mockImplementation((_type, cb) => {
      cb.adStarted?.();
      cb.adError?.('network_blocked');
    });

    const engine = { setAdPaused: vi.fn() };
    const audio = { setAdMute: vi.fn() };
    const adMgr = new AdManager(sdk, engine, audio, bus);
    adMgr.adsEnabled = true; // exercise guards (launch build ships with ads off)

    const ok = await adMgr.showRewarded('test_error_recovery');
    expect(ok).toBe(false);
    expect(engine.setAdPaused).toHaveBeenNthCalledWith(1, true);
    expect(engine.setAdPaused).toHaveBeenNthCalledWith(2, false);
    expect(audio.setAdMute).toHaveBeenNthCalledWith(1, true);
    expect(audio.setAdMute).toHaveBeenNthCalledWith(2, false);
  });

  it('enforces strict 4-minute cooldown on Save Dropped Loot offer', () => {
    const bus = new EventBus();
    const sdk = new CrazyGamesService(bus);
    const adMgr = new AdManager(sdk, { setAdPaused: () => {} }, { setAdMute: () => {} }, bus);
    adMgr.adsEnabled = true;

    const t0 = 1_000_000;
    expect(adMgr.canOfferSaveLoot(t0)).toBe(true);
    adMgr.markSaveLootOffered(t0);
    expect(adMgr.canOfferSaveLoot(t0 + 60_000)).toBe(false);
    expect(adMgr.canOfferSaveLoot(t0 + 240_000)).toBe(true);
  });
});

describe('Launch build: ads disabled', () => {
  it('never offers or runs ads when ADS_ENABLED is false', async () => {
    const bus = new EventBus();
    const sdk = new CrazyGamesService(bus);
    const adMgr = new AdManager(sdk, { setAdPaused: () => {} }, { setAdMute: () => {} }, bus);
    expect(adMgr.adsEnabled).toBe(false);
    expect(adMgr.canOfferSaveLoot(1_000_000)).toBe(false);
    expect(await adMgr.showRewarded('x')).toBe(false);
  });
});
