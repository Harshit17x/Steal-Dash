import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { InputManager } from '../src/core/InputManager';
import {
  BASE_DISPLAY_SPEED,
  getDisplayedSpeed,
  getRealSpeedMultiplier,
  getSpeedUpgradeCost,
  MAX_SPEED_LEVEL,
} from '../src/data/speedConfig';
import { computeEffectiveSpeed } from '../src/entities/PlayerController';
import { AdManager } from '../src/sdk/AdManager';
import { CrazyGamesService } from '../src/sdk/CrazyGamesService';
import { GameStore } from '../src/state/GameStore';
import { CURRENT_SAVE_VERSION, sanitizeSaveData } from '../src/state/SaveManager';
import { EconomySystem } from '../src/systems/EconomySystem';
import { ModalManager } from '../src/ui/ModalManager';
import { StealPromptUI } from '../src/ui/StealPromptUI';

describe('V3 Phase 1: A1 Shoe Shop & Speed, A9 Settings, A4 StealPromptUI', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() {
        return store.size;
      },
    });
  });

  it('computes speed stats, costs, and PlayerController speed multiplier across upgrades', () => {
    expect(getDisplayedSpeed(0)).toBe(BASE_DISPLAY_SPEED);
    expect(getDisplayedSpeed(1)).toBe(55);
    expect(getDisplayedSpeed(2)).toBe(60);
    expect(getSpeedUpgradeCost(0)).toBe(1800);
    expect(getSpeedUpgradeCost(1)).toBe(2380);
    expect(getSpeedUpgradeCost(MAX_SPEED_LEVEL)).toBe(0);

    const v0 = computeEffectiveSpeed(10, 0, 0, 0, 0);
    const v5 = computeEffectiveSpeed(10, 0, 0, 0, 5);
    expect(v5).toBeCloseTo(10 * getRealSpeedMultiplier(5), 4);
    expect(v5).toBeGreaterThan(v0);

    const bus = new EventBus();
    const store = new GameStore(bus);
    expect(store.buySpeedUpgrade().ok).toBe(false);
    store.addCash(4500);
    const r1 = store.buySpeedUpgrade();
    expect(r1).toEqual({ ok: true, newLevel: 1, cost: 1800 });
    const r2 = store.buySpeedUpgrade();
    expect(r2).toEqual({ ok: true, newLevel: 2, cost: 2380 });
    expect(store.state.cash).toBe(320);
  });

  it('migrates v5 saves to v6 preserving speedLevel and A9 settings', () => {
    expect(CURRENT_SAVE_VERSION).toBe(7);
    const clean = sanitizeSaveData({
      version: 5,
      cash: 500,
      speedLevel: 4,
      settings: { cameraSensitivity: 1.75, invertX: true, invertY: true },
    });
    expect(clean.version).toBe(7);
    expect(clean.speedLevel).toBe(4);
    expect(clean.settings.cameraSensitivity).toBe(1.75);
    expect(clean.settings.invertX).toBe(true);
    expect(clean.settings.invertY).toBe(true);

    const clamped = sanitizeSaveData({
      speedLevel: 999,
      settings: { cameraSensitivity: 9.0 },
    });
    expect(clamped.speedLevel).toBe(MAX_SPEED_LEVEL);
    expect(clamped.settings.cameraSensitivity).toBe(2.0);
  });

  it('accepts single-event camera drags and keeps small right clicks for gadgets', () => {
    const canvas = document.createElement('canvas');
    const input = new InputManager();
    input.attach(canvas, undefined, 'desktop');
    try {
      const drag = (x: number) => {
        canvas.dispatchEvent(new MouseEvent('pointerdown', { button: 2, clientX: 10 }));
        window.dispatchEvent(new MouseEvent('pointermove', { buttons: 2, clientX: x }));
        window.dispatchEvent(new MouseEvent('pointerup', { button: 2, clientX: x }));
        return input.poll();
      };
      expect(drag(13)).toMatchObject({ cameraYawDelta: 0, gadgetPressed: true });
      const flick = drag(34);
      expect(flick.cameraYawDelta).toBeCloseTo(-20 * 0.005);
      expect(flick.gadgetPressed).toBe(false);
      expect(input.poll().cameraYawDelta).toBe(0);
    } finally {
      input.detach();
    }
  });

  it('applies camera sensitivity and invertX/Y in InputManager without losing look sign control', () => {
    const input = new InputManager();
    input.addTouchLookDelta(10, 10);
    const base = input.poll();

    input.setCameraSensitivity(2.0);
    input.setInvertAxes(true, true);
    input.addTouchLookDelta(10, 10);
    const flipped = input.poll();

    expect(flipped.cameraYawDelta).toBeCloseTo(-base.cameraYawDelta * 2, 5);
    expect(flipped.cameraPitchDelta).toBeCloseTo(-base.cameraPitchDelta * 2, 5);
  });

  it('exposes A9 Guide, Haptics, Sensitivity, and Invert toggles inside Settings modal', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const economy = new EconomySystem(store, bus);
    const sdk = new CrazyGamesService(bus);
    const adMgr = new AdManager(sdk, { setAdPaused: () => {} }, { setAdMute: () => {} }, bus);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const modals = new ModalManager(host, store, economy, adMgr, bus);

    modals.openSettingsModal(() => {}, () => {});

    const guideBtn = host.querySelector('[data-setting="guide"]') as HTMLButtonElement;
    const hapticsBtn = host.querySelector('[data-setting="haptics"]') as HTMLButtonElement;
    const invertXBtn = host.querySelector('[data-setting="invert-x"]') as HTMLButtonElement;
    expect(guideBtn.textContent).toBe('ON');
    expect(hapticsBtn.textContent).toBe('ON');

    guideBtn.click();
    expect(localStorage.getItem('sd_guide')).toBe('0');
    (host.querySelector('[data-setting="haptics"]') as HTMLButtonElement).click();
    expect(localStorage.getItem('sd_haptics')).toBe('0');
    invertXBtn.click();
    expect(store.state.settings.invertX).toBe(true);
    (host.querySelector('[data-setting="invert-y"]') as HTMLButtonElement).click();
    expect(store.state.settings.invertY).toBe(true);

    modals.dispose();
  });

  it('opens Shoe Shop modal, upgrades speed stat, and triggers shake feedback when broke', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const economy = new EconomySystem(store, bus);
    const sdk = new CrazyGamesService(bus);
    const adMgr = new AdManager(sdk, { setAdPaused: () => {} }, { setAdMute: () => {} }, bus);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const modals = new ModalManager(host, store, economy, adMgr, bus);
    const onBought = vi.fn();

    modals.openShoeShopModal(onBought);
    expect(host.querySelector('.sd-panel-title')?.textContent).toContain('Shoe Shop');
    const brokeBtn = host.querySelector('.modal-item button') as HTMLButtonElement;
    brokeBtn.click();
    expect(brokeBtn.classList.contains('sd-btn--error-shake')).toBe(true);

    store.addCash(5000);
    modals.openShoeShopModal(onBought);
    const buyBtn = host.querySelector('.modal-item button') as HTMLButtonElement;
    buyBtn.click();
    expect(onBought).toHaveBeenCalledWith(1);
    expect(store.state.speedLevel).toBe(1);
    modals.dispose();
  });

  it('renders a single pooled StealPromptUI with circular progress ring synchronized to hold progress', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const prompt = new StealPromptUI(host, 'F');

    prompt.update(
      { focusId: 'relic_1', label: 'Steal · Golden Idol', color: '#ffd34d', progress: 0.5, holdTime: 0.6, locked: false, completedId: null },
      false
    );
    expect(host.querySelectorAll('.sd-interact').length).toBe(1);
    expect(prompt.isVisible()).toBe(true);
    expect(host.querySelector('.sd-interact-label')?.textContent).toBe('Hold · Steal · Golden Idol');
    expect((host.querySelector('.sd-interact-fill') as HTMLElement).style.width).toBe('50%');

    // Touch mode hides desktop floating prompt so only the circular mobile button handles input
    prompt.update(
      { focusId: 'relic_1', label: 'Steal · Golden Idol', color: '#ffd34d', progress: 0.75, holdTime: 0.6, locked: false, completedId: null },
      true
    );
    expect(prompt.isVisible()).toBe(false);
    prompt.dispose();
  });
});
