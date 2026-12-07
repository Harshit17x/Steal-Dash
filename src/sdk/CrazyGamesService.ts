import type { EventBus } from '../core/EventBus';
import type { CloudStorageAdapter } from '../state/SaveManager';
import type { CrazyGamesAdCallbacks, CrazyGamesSDKInstance } from './crazygames';

function createLocalMockSDK(): CrazyGamesSDKInstance {
  const mem = new Map<string, string>();
  return {
    environment: 'local',
    init: async () => {},
    game: {
      loadingStart: () => {},
      loadingStop: () => {},
      gameplayStart: () => {},
      gameplayStop: () => {},
      happytime: () => {},
    },
    ad: {
      requestAd: (_type, callbacks) => {
        callbacks.adStarted?.();
        setTimeout(() => {
          callbacks.adFinished?.();
        }, 120);
      },
    },
    data: {
      getItem: (key) => mem.get(key) ?? null,
      setItem: (key, value) => {
        mem.set(key, value);
      },
    },
    user: {
      getUser: async () => null,
    },
  };
}

export class CrazyGamesService {
  private sdk: CrazyGamesSDKInstance = createLocalMockSDK();
  private initialized = false;
  private isLiveSDK = false;
  private gameplayActive = false;
  private resumeGameplayAfterModal = false;
  private resumeGameplayAfterHidden = false;

  constructor(private bus: EventBus) {
    this.wireLifecycleEvents();
  }

  async init(): Promise<void> {
    if (this.initialized) return;

    await this.waitForScriptIfHosted();
    const globalSdk = typeof window !== 'undefined' ? window.CrazyGames?.SDK : undefined;
    if (globalSdk) {
      try {
        await globalSdk.init();
        this.sdk = globalSdk;
        this.isLiveSDK = globalSdk.environment === 'crazygames';
      } catch {
        this.sdk = createLocalMockSDK();
        this.isLiveSDK = false;
      }
    }
    this.initialized = true;
  }

  private waitForScriptIfHosted(): Promise<void> {
    if (typeof window === 'undefined') return Promise.resolve();
    if (window.CrazyGames?.SDK) return Promise.resolve();

    const host = window.location.hostname;
    const likelyHosted =
      host.includes('crazygames') || host.includes('1001juegos') || window.location.search.includes('cg_qa');
    if (!likelyHosted) return Promise.resolve();

    const scriptEl = document.getElementById('crazygames-sdk-script');
    if (!scriptEl) return Promise.resolve();

    return new Promise((resolve) => {
      const timer = setTimeout(resolve, 1500);
      scriptEl.addEventListener(
        'load',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
      scriptEl.addEventListener(
        'error',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
    });
  }

  isCrazyGamesEnvironment(): boolean {
    return this.isLiveSDK;
  }

  loadingStart(): void {
    try {
      this.sdk.game.loadingStart();
    } catch {
      // ignore SDK telemetry failure
    }
  }

  loadingStop(): void {
    try {
      this.sdk.game.loadingStop();
    } catch {
      // ignore
    }
  }

  gameplayStart(): void {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    try {
      this.sdk.game.gameplayStart();
    } catch {
      // ignore
    }
  }

  gameplayStop(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    try {
      this.sdk.game.gameplayStop();
    } catch {
      // ignore
    }
  }

  happytime(): void {
    try {
      this.sdk.game.happytime();
    } catch {
      // ignore
    }
  }

  requestAd(type: 'midgame' | 'rewarded', callbacks: CrazyGamesAdCallbacks): void {
    this.sdk.ad.requestAd(type, callbacks);
  }

  getCloudStorageAdapter(): CloudStorageAdapter | null {
    if (!this.isLiveSDK) return null;
    return {
      getItem: async (key) => (await this.sdk.data.getItem(key)) ?? null,
      setItem: async (key, value) => {
        await this.sdk.data.setItem(key, value);
      },
    };
  }

  async getUsername(): Promise<string | null> {
    try {
      const user = await this.sdk.user?.getUser();
      return user?.username ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Reliable device type from the CrazyGames SDK (`user.systemInfo`).
   * Returns null when the SDK can't tell us (local dev / disabled), so callers
   * can fall back to a touch heuristic. The docs warn against deciding
   * "mobile controls" from `ontouchstart` alone: many laptops have touchscreens.
   */
  getDeviceType(): 'desktop' | 'mobile' | 'tablet' | null {
    const type = this.sdk.user?.systemInfo?.device?.type;
    return type === 'desktop' || type === 'mobile' || type === 'tablet' ? type : null;
  }

  private wireLifecycleEvents(): void {
    this.bus.on('MODAL_OPENED', () => {
      if (this.gameplayActive) {
        this.resumeGameplayAfterModal = true;
        this.gameplayStop();
      }
    });
    this.bus.on('MODAL_CLOSED', () => {
      if (this.resumeGameplayAfterModal) {
        this.resumeGameplayAfterModal = false;
        this.gameplayStart();
      }
    });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          if (this.gameplayActive) {
            this.resumeGameplayAfterHidden = true;
            this.gameplayStop();
          }
        } else if (this.resumeGameplayAfterHidden) {
          this.resumeGameplayAfterHidden = false;
          this.gameplayStart();
        }
      });
    }
    this.bus.on('LOOT_PLACED', ({ isFirstMythic }) => {
      if (isFirstMythic) this.happytime();
    });
    this.bus.on('EGG_HATCHED', ({ isFirstHighRarity }) => {
      if (isFirstHighRarity) this.happytime();
    });
    this.bus.on('REBIRTH_TRIGGERED', () => {
      this.happytime();
    });
  }
}
