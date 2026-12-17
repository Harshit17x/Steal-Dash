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
  private playable=false;
  private modals=new Set<string>();

  constructor(private bus: EventBus) {
    this.wireLifecycleEvents();
  }

  async init(): Promise<void> {
    if (this.initialized) return;

    const script=document.getElementById('crazygames-sdk-script');
    const connect=async()=>{
      if (!window.CrazyGames?.SDK && script) {
        // Portal preview, iframe mirrors and the apps need the same lifecycle.
        await new Promise<void>(ready=>{
          script.addEventListener('load',()=>ready(),{once:true});
          script.addEventListener('error',()=>ready(),{once:true});
        });
      }
      const sdk=window.CrazyGames?.SDK;
      if(!sdk) return;
      await sdk.init();
      if(sdk.environment==='disabled') return;
      this.sdk=sdk;
      this.isLiveSDK=sdk.environment==='crazygames';
      // A slow script may finish after the first frame. Replay only the
      // current state, never a start hidden behind a modal or another tab.
      if(this.gameplayActive) sdk.game.gameplayStart();
    };
    let timer:ReturnType<typeof setTimeout>|undefined;
    await Promise.race([
      connect().catch(()=>{}),
      new Promise<void>(resolve=>{timer=setTimeout(resolve,1800);}),
    ]);
    clearTimeout(timer);
    this.initialized=true;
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
    this.playable=true;
    this.syncGameplay();
  }

  gameplayStop(): void {
    this.playable=false;
    this.syncGameplay();
  }

  private syncGameplay(){
    const active=this.playable && !document.hidden && this.modals.size===0;
    if (active===this.gameplayActive) return;
    this.gameplayActive=active;
    try {
      if(active) this.sdk.game.gameplayStart();
      else this.sdk.game.gameplayStop();
    } catch { /* SDK telemetry must not interrupt play. */ }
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
    this.bus.on('MODAL_OPENED', ({modalId}) => {
      this.modals.add(modalId);
      this.syncGameplay();
    });
    this.bus.on('MODAL_CLOSED', ({modalId}) => {
      this.modals.delete(modalId);
      this.syncGameplay();
    });
    if(typeof document!=='undefined') document.addEventListener('visibilitychange',()=>this.syncGameplay());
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
