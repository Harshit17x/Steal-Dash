import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { CrazyGamesService } from '../src/sdk/CrazyGamesService';
import { TitleScreen } from '../src/ui/TitleScreen';

describe('Phase 1 First Impression (Loading, TitleScreen & SDK)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('includes daytime sky loading screen with runner silhouette, percentage, and tips', () => {
    const html = new TextDecoder('utf-8').decode(readFileSync(resolve(process.cwd(), 'index.html')));
    expect(html).toContain('id="loading-overlay"');
    expect(html).toContain('id="loading-runner"');
    expect(html).toContain('id="loading-bar-fill"');
    expect(html).toContain('id="loading-pct"');
    expect(html).toContain('id="loading-tip"');
    expect(html).toContain('STEAL');
    expect(html).toContain('&amp; DASH');
    expect(html).toContain('Heavier relics slow you down!');
  });

  it('renders TitleScreen with offline welcome banner and triggers PLAY', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);

    const onPlay = vi.fn();
    const onOpenSettings = vi.fn();
    let muted = false;
    const title = new TitleScreen(host, {
      offlineAmount: 450,
      savedCash: 1000,
      hasSave: true,
      muted,
      onPlay,
      onOpenSettings,
      onToggleSound: () => {
        muted = !muted;
        return muted;
      },
    });

    expect(host.textContent).toContain('STEAL');
    expect(host.textContent).toContain('& DASH');
    expect(host.textContent).toContain('Welcome back! +$450 earned while away');

    const buttons = Array.from(host.querySelectorAll('button'));
    const settingsBtn = buttons.find((b) => b.textContent?.includes('Settings'));
    const soundBtn = buttons.find((b) => b.textContent?.includes('Sound:'));
    const playBtn = buttons.find((b) => b.textContent?.includes('PLAY'));

    settingsBtn?.click();
    expect(onOpenSettings).toHaveBeenCalledTimes(1);

    soundBtn?.click();
    expect(soundBtn?.textContent).toContain('Sound: OFF');

    playBtn?.click();
    expect(onPlay).toHaveBeenCalledWith(false);

    title.hide();
    expect(host.querySelector('.title-screen')?.classList.contains('hidden')).toBe(true);
    title.dispose();
  });

  it('previews all four islands and returns to the title without starting play', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const onMapView = vi.fn(), onPlay = vi.fn();
    const title = new TitleScreen(host, {
      offlineAmount: 0, savedCash: 0, hasSave: false, muted: true,
      onPlay, onMapView, onOpenSettings: vi.fn(), onToggleSound: () => false,
    });
    const button = (label: string) => [...host.querySelectorAll('button')].find(b => b.textContent === label)!;
    for (const name of ['Map', 'Gold Bank', 'Laser Hall', 'Deep Vault']) button(name).click();
    expect(button('Deep Vault').getAttribute('aria-pressed')).toBe('true');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    expect(onMapView.mock.calls).toEqual([['hub'], ['z1'], ['z2'], ['z3'], [null]]);
    expect(document.activeElement).toBe(button('Map'));
    expect(onPlay).not.toHaveBeenCalled();
    title.dispose();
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
