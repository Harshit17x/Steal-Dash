export interface CrazyGamesAdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (error: unknown) => void;
}

export interface CrazyGamesSDKInstance {
  environment: 'crazygames' | 'local' | 'disabled';
  init: () => Promise<void>;
  game: {
    loadingStart: () => void;
    loadingStop: () => void;
    gameplayStart: () => void;
    gameplayStop: () => void;
    happytime: () => void;
  };
  ad: {
    requestAd: (type: 'midgame' | 'rewarded', callbacks: CrazyGamesAdCallbacks) => void;
  };
  data: {
    getItem: (key: string) => Promise<string | null> | string | null;
    setItem: (key: string, value: string) => Promise<void> | void;
  };
  user?: {
    getUser: () => Promise<{ username: string; profilePictureUrl?: string } | null>;
    systemInfo?: {
      device?: { type?: 'desktop' | 'mobile' | 'tablet' };
      os?: { name?: string; version?: string };
      browser?: { name?: string; version?: string };
    };
  };
}

declare global {
  interface Window {
    CrazyGames?: {
      SDK: CrazyGamesSDKInstance;
    };
  }
}

export {};
