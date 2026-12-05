import type { AudioManager } from '../core/AudioManager';
import type { EventBus } from '../core/EventBus';
import type { GameEngine } from '../core/GameEngine';
import type { CrazyGamesService } from './CrazyGamesService';

const SAVE_LOOT_COOLDOWN_MS = 4 * 60 * 1000; // 4 minutes strict QA cooldown
const MIDGAME_MIN_INTERVAL_MS = 3 * 60 * 1000;
/** No midgame ad in a player's first minutes: an ad on the very first death kills retention. */
const MIDGAME_FIRST_AD_GRACE_MS = 2 * 60 * 1000;

/**
 * Launch switch: the first CrazyGames release ships WITHOUT ads. With this off
 * every ad call resolves `false` immediately and the UI hides / replaces every
 * ad button (coins / diamonds instead).
 */
export const ADS_ENABLED = false;

export class AdManager {
  /** UI checks this before showing any "Watch Ad" button. */
  /** Launch build: ads off. Tests flip this to exercise the ad-safety guards. */
  adsEnabled = ADS_ENABLED;
  private adInFlight = false;
  private lastSaveLootOfferMs = -SAVE_LOOT_COOLDOWN_MS;
  private readonly sessionStartMs = Date.now();
  private lastMidgameAdMs = -Infinity;

  constructor(
    private sdk: CrazyGamesService,
    private engine: Pick<GameEngine, 'setAdPaused'>,
    private audio: Pick<AudioManager, 'setAdMute'>,
    private bus: EventBus
  ) {}

  isAdInFlight(): boolean {
    return this.adInFlight;
  }

  canOfferSaveLoot(nowMs = Date.now()): boolean {
    if (!this.adsEnabled) return false;
    return nowMs - this.lastSaveLootOfferMs >= SAVE_LOOT_COOLDOWN_MS;
  }

  getSaveLootCooldownRemainingSec(nowMs = Date.now()): number {
    const rem = SAVE_LOOT_COOLDOWN_MS - (nowMs - this.lastSaveLootOfferMs);
    return Math.max(0, Math.ceil(rem / 1000));
  }

  markSaveLootOffered(nowMs = Date.now()): void {
    this.lastSaveLootOfferMs = nowMs;
  }

  showRewarded(placement: string): Promise<boolean> {
    return this.runAd('rewarded', placement);
  }

  showMidgame(placement: string, nowMs = Date.now()): Promise<boolean> {
    if (nowMs - this.sessionStartMs < MIDGAME_FIRST_AD_GRACE_MS) {
      return Promise.resolve(false);
    }
    if (nowMs - this.lastMidgameAdMs < MIDGAME_MIN_INTERVAL_MS) {
      return Promise.resolve(false);
    }
    this.lastMidgameAdMs = nowMs;
    return this.runAd('midgame', placement);
  }

  private runAd(adType: 'rewarded' | 'midgame', placement: string): Promise<boolean> {
    if (!this.adsEnabled || this.adInFlight) return Promise.resolve(false);
    this.adInFlight = true;

    return new Promise((resolve) => {
      let settled = false;
      const cleanup = (success: boolean, error?: string) => {
        if (settled) return;
        settled = true;
        this.adInFlight = false;
        this.engine.setAdPaused(false);
        this.audio.setAdMute(false);
        this.bus.emit('AD_ENDED', { placement, adType, success, error });
        resolve(success);
      };

      try {
        this.sdk.requestAd(adType, {
          adStarted: () => {
            this.engine.setAdPaused(true);
            this.audio.setAdMute(true);
            this.bus.emit('AD_STARTED', { placement, adType });
          },
          adFinished: () => cleanup(true),
          adError: (err) => cleanup(false, String(err ?? 'ad_error')),
        });
      } catch (err) {
        cleanup(false, String(err));
      }
    });
  }
}
