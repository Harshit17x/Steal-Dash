/**
 * C8 — Guide arrows v2 policy.
 *
 * - Chased mode: while a guard or the Warden is chasing, the guide points to the
 *   nearest safe point (home plot / hub) in red-orange, with extra path cost
 *   around the chaser so the route bends away from it.
 * - Retire for experts: after 15 min of total play the arrows fade out, and come
 *   back when the player idles > 20 s, while chased, or for 12 s when an
 *   objective type appears that they haven't been guided to this session.
 *
 * Pure logic; AdvancedFeatures feeds it and applies `alpha` to GuideArrows.
 */
import type { GuideTarget } from './GuideArrows';

export const CHASED_COLOR = 0xff5a36;
export const EXPERT_AFTER_SEC = 15 * 60;
export const IDLE_SHOW_SEC = 20;
export const NEW_KIND_SHOW_SEC = 12;
/** V4 D6: hold the locator key → the line shows for this long, then fades. */
export const LOCATOR_SHOW_SEC = 4;
const FADE_PER_SEC = 1.6;

export interface DirectorInput {
  dt: number;
  player: { x: number; y: number; z: number };
  /** Player is giving movement input. */
  moving: boolean;
  /** The normal objective from the game (main.ts pickGuideTarget). */
  base: GuideTarget | null;
  /** Position of whoever is chasing the player, if anyone. */
  chaser: { x: number; z: number } | null;
  /** Safe points (home plot centre, hub). The nearest one is used. */
  safe: readonly { x: number; y: number; z: number }[];
  /** V4 D6: locator key held (hold R / tap compass). */
  locator?: boolean;
  /** V4 D6: guide defaults off after the tutorial (arrows only on demand / idle / chased). */
  retireAfterTutorial?: boolean;
}

export class GuideDirector {
  /** Total play seconds (persisted by the caller). */
  playTime: number;
  alpha = 1;
  mode: 'normal' | 'chased' | 'retired' = 'normal';
  /** Most recent resolved guide target (including chased safe-point target). */
  lastTarget: GuideTarget | null = null;
  private idle = 0;
  private showTimer = 0;
  private locatorTimer = 0;
  private seenKinds = new Set<string>();
  private chasedTarget: GuideTarget;

  constructor(playTime = 0, makeVec: (x: number, y: number, z: number) => GuideTarget['position']) {
    this.playTime = playTime;
    this.chasedTarget = { position: makeVec(0, 0, 0), color: CHASED_COLOR, kind: 'chased', avoid: [], repathEvery: 0.5 };
  }

  /** Remaining seconds on the active locator pulse (0..LOCATOR_SHOW_SEC). */
  get locatorRemaining(): number {
    return this.locatorTimer;
  }

  update(i: DirectorInput): GuideTarget | null {
    this.playTime += i.dt;
    this.idle = i.moving ? 0 : this.idle + i.dt;
    this.showTimer = Math.max(0, this.showTimer - i.dt);
    this.locatorTimer = i.locator ? LOCATOR_SHOW_SEC : Math.max(0, this.locatorTimer - i.dt);

    if (i.chaser && i.safe.length > 0) {
      let best = i.safe[0]!;
      let bd = Infinity;
      for (const s of i.safe) {
        const d = Math.hypot(s.x - i.player.x, s.z - i.player.z);
        if (d < bd) { bd = d; best = s; }
      }
      this.mode = 'chased';
      this.fadeTo(1, i.dt);
      this.chasedTarget.position.set(best.x, best.y, best.z);
      this.chasedTarget.avoid = [{ x: i.chaser.x, z: i.chaser.z, r: 7, cost: 16 }];
      // A generic safe point cannot bank cargo. Keep the marked hand-in and route around the guard.
      if (i.base && (i.base.kind === 'drop' || i.base.kind === 'donate' ||
          (i.base.pinned && ['home','seal','bonus','tunnel','roof','event'].includes(i.base.kind ?? '')))) {
        this.lastTarget = { ...i.base, avoid: this.chasedTarget.avoid, repathEvery: 0.5 };
        return this.lastTarget;
      }
      this.lastTarget = this.chasedTarget;
      return this.chasedTarget;
    }

    const kind = i.base?.kind;
    if (kind && !this.seenKinds.has(kind)) {
      this.seenKinds.add(kind);
      if (this.playTime >= EXPERT_AFTER_SEC) this.showTimer = NEW_KIND_SHOW_SEC;
    }
    const expert = (this.playTime >= EXPERT_AFTER_SEC || i.retireAfterTutorial === true) && kind !== 'tutorial';
    const show = i.base?.pinned || !expert || this.idle >= IDLE_SHOW_SEC || this.showTimer > 0 || this.locatorTimer > 0;
    this.mode = show ? 'normal' : 'retired';
    this.fadeTo(show ? 1 : 0, i.dt);
    this.lastTarget = i.base;
    return i.base;
  }

  private fadeTo(v: number, dt: number): void {
    const step = FADE_PER_SEC * dt;
    this.alpha = this.alpha < v ? Math.min(v, this.alpha + step) : Math.max(v, this.alpha - step);
  }
}
