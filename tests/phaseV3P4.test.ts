import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EventBus } from '../src/core/EventBus';
import { AURA_COSMETICS } from '../src/data/cosmeticConfig';
import { RARITY_RANK, rollRelicForZoneWeighted } from '../src/data/lootConfig';
import { getUnlockedPedestalIndices, PLOT_EXPANSIONS } from '../src/data/tycoonConfig';
import { PlayerController } from '../src/entities/PlayerController';
import { AdManager } from '../src/sdk/AdManager';
import { CrazyGamesService } from '../src/sdk/CrazyGamesService';
import { GameStore } from '../src/state/GameStore';
import { sanitizeSaveData } from '../src/state/SaveManager';
import { EconomySystem } from '../src/systems/EconomySystem';
import { ModalManager } from '../src/ui/ModalManager';

describe('V3 Phase 4: A2 Plot Expansion, A7 6 Cosmetic Auras, A8 Biome Weighting', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    const ls = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => ls.get(k) ?? null,
      setItem: (k: string, v: string) => {
        ls.set(k, String(v));
      },
      removeItem: (k: string) => {
        ls.delete(k);
      },
      clear: () => ls.clear(),
      key: (i: number) => Array.from(ls.keys())[i] ?? null,
      get length() {
        return ls.size;
      },
    });
  });

  it('expands home plot in 3 stages, unlocking 2 pedestals per stage and resetting cleanly on rebirth', () => {
    expect(PLOT_EXPANSIONS.length).toBe(3);
    const bus = new EventBus();
    const store = new GameStore(bus);

    expect(store.state.plotStage).toBe(0);
    expect(getUnlockedPedestalIndices(store.state.unlockedPads, 0).size).toBe(1);

    // Stage 1 requires $12,000
    expect(store.buyPlotExpansion().ok).toBe(false);
    store.addCash(800_000);

    expect(store.buyPlotExpansion()).toEqual({ ok: true, newStage: 1, cost: 12_000 });
    expect(getUnlockedPedestalIndices(store.state.unlockedPads, 1).has(8)).toBe(true);
    expect(getUnlockedPedestalIndices(store.state.unlockedPads, 1).has(9)).toBe(true);

    expect(store.buyPlotExpansion()).toEqual({ ok: true, newStage: 2, cost: 110_000 });
    expect(getUnlockedPedestalIndices(store.state.unlockedPads, 2).has(11)).toBe(true);

    expect(store.buyPlotExpansion()).toEqual({ ok: true, newStage: 3, cost: 650_000 });
    expect(getUnlockedPedestalIndices(store.state.unlockedPads, 3).has(13)).toBe(true);
    expect(store.buyPlotExpansion().ok).toBe(false);

    store.applyRebirth();
    expect(store.state.plotStage).toBe(0);
  });

  it('provides 6 coin-bought auras, persists auraId, opens Aura Shop, and renders 1 aura mesh', () => {
    const paidAuras = AURA_COSMETICS.filter((a) => (a.coinsCost ?? 0) > 0);
    expect(paidAuras.length).toBe(6);

    const bus = new EventBus();
    const store = new GameStore(bus);
    const economy = new EconomySystem(store, bus);
    const sdk = new CrazyGamesService(bus);
    const adMgr = new AdManager(sdk, { setAdPaused: () => {} }, { setAdMute: () => {} }, bus);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const modals = new ModalManager(host, store, economy, adMgr, bus);

    const player = new PlayerController(store, bus);
    const dummyGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    const parts = new Map<string, THREE.Mesh>([['player_torso', new THREE.Mesh(dummyGeo)]]);
    player.initVisuals(parts, new Map(), new THREE.MeshStandardMaterial(), new THREE.Vector3(0, 0, 0));

    const auraMesh = player.group.getObjectByName('player_aura_ring') as THREE.Mesh | undefined;
    expect(auraMesh).toBeTruthy();
    expect(auraMesh?.visible).toBe(false);

    store.addCoins(100);
    modals.openAuraShopModal();
    expect(host.querySelector('.sd-panel-title')?.textContent).toContain('Aura Shop');
    const cyanBtn = Array.from(host.querySelectorAll('.modal-card-tile')).find((el) =>
      el.textContent?.includes('Volt Orbit')
    )?.querySelector('button') as HTMLButtonElement;
    cyanBtn.click();
    expect(store.state.cosmetics.auraId).toBe('aura_cyan');
    expect(store.state.coins).toBe(15);
    expect(auraMesh?.visible).toBe(true);

    const clean = sanitizeSaveData(store.exportSnapshot());
    expect(clean.cosmetics.auraId).toBe('aura_cyan');
    modals.dispose();
  });

  it('weights rarer zone relics higher at greater distances from Hub (A8)', () => {
    let nearRareScore = 0;
    let farRareScore = 0;
    const samples = 500;
    for (let i = 0; i < samples; i++) {
      const t = (i + 0.5) / samples;
      nearRareScore += RARITY_RANK[rollRelicForZoneWeighted(1, 45, () => t).rarity];
      farRareScore += RARITY_RANK[rollRelicForZoneWeighted(1, 115, () => t).rarity];
    }
    expect(farRareScore).toBeGreaterThan(nearRareScore);
  });
});
