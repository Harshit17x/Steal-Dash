import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { CrazyGamesService } from '../src/sdk/CrazyGamesService';
import { islandMapButton } from '../src/ui/TitleScreen';

describe('Phase 1 First Impression (Loading, TitleScreen & SDK)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('includes immediate load feedback and a clear objective without a Play gate', () => {
    const html = new TextDecoder('utf-8').decode(readFileSync(resolve(process.cwd(), 'index.html')));
    expect(html).toContain('id="loading-overlay"');
    expect(html).toContain('id="loading-art"');
    expect(html).toContain('id="loading-bar-fill"');
    expect(html).toContain('id="loading-pct"');
    expect(html).toContain('id="loading-tip"');
    expect(html).toContain('STEAL');
    expect(html).toContain('&amp; DASH');
    expect(html).toContain('four Sun Keys');
    expect(html).not.toContain('title-play');
  });

  it('opens all four island views from the HUD and restores the player view on Escape', () => {
    const view = vi.fn();
    const map = islandMapButton(document.body, view);
    document.body.append(map);
    expect(view).not.toHaveBeenCalled();
    map.click();
    const tabs = document.querySelectorAll<HTMLButtonElement>('.title-atlas button');
    for (const index of [1, 2, 3]) tabs[index]!.click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(view.mock.calls.flat()).toEqual(['hub', 'z1', 'z2', 'z3', null]);
    expect(document.activeElement).toBe(map);
  });

  it('does not call gameplayStart on modal close while still on TitleScreen', async () => {
    const bus = new EventBus();
    const startSpy = vi.fn();
    const stopSpy = vi.fn();
    vi.stubGlobal('window', {
      ...window,
      location: window.location,
      CrazyGames: {
        SDK: {
          environment: 'local',
          init: async () => {},
          game: {
            loadingStart: () => {},
            loadingStop: () => {},
            gameplayStart: startSpy,
            gameplayStop: stopSpy,
            happytime: () => {},
          },
          ad: { requestAd: () => {} },
          data: { getItem: () => null, setItem: () => {} },
        },
      },
    });

    const sdk = new CrazyGamesService(bus);
    await sdk.init();

    // Opening and closing Settings on Title Screen must NOT fire gameplayStart
    bus.emit('MODAL_OPENED', { modalId: 'settings' });
    bus.emit('MODAL_CLOSED', { modalId: 'settings' });
    expect(startSpy).not.toHaveBeenCalled();

    // Pressing PLAY calls gameplayStart, then modals properly pause/resume gameplay
    sdk.gameplayStart();
    expect(startSpy).toHaveBeenCalledTimes(1);
    bus.emit('MODAL_OPENED', { modalId: 'settings' });
    expect(stopSpy).toHaveBeenCalledTimes(1);
    bus.emit('MODAL_CLOSED', { modalId: 'settings' });
    expect(startSpy).toHaveBeenCalledTimes(2);

    vi.unstubAllGlobals();
  });
});
