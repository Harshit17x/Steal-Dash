/**
 * C6 — proximity interaction system.
 *
 * Everything you can "use" (relics to steal, hub kiosks, later shop stalls)
 * registers here. Each tick exactly one target is focused (distance + facing,
 * with hysteresis so the prompt never flickers between two neighbours), and
 * holding the interact input fills its progress. Moving away, jumping, or
 * getting caught cancels a hold. holdTime 0 = instant on press.
 */
export type InteractRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';

export interface InteractableDef {
  id: string;
  /** Live reference is fine (read every tick). */
  position: { x: number; y: number; z: number };
  radius: number;
  /** Prompt verb + name, e.g. "Steal · Golden Idol". */
  label: string | (() => string);
  /** Prompt accent colour (CSS). */
  color?: string | (() => string);
  holdTime: number | (() => number);
  /** Max |dy| between player feet and the interactable. */
  maxDy?: number;
  /** Higher wins ties (e.g. relics over kiosks). */
  priority?: number;
  /** Spending requires a new press after entering the pad. */
  requirePress?: boolean;
  canUse?: () => boolean;
  /** If this returns a string the target is shown but locked (prompt shows the reason, no progress). */
  locked?: () => string | null;
  onComplete: () => void;
  onProgress?: (t: number) => void;
}

export interface InteractContext {
  x: number;
  y: number;
  z: number;
  /** Facing yaw; forward = (-sin yaw, -cos yaw) as in PlayerController. */
  yaw: number;
  held: boolean;
  pressed: boolean;
  /** True while airborne/stunned/respawning — blocks and cancels holds. */
  blocked: boolean;
}

export interface InteractState {
  focusId: string | null;
  label: string;
  color: string;
  progress: number;
  holdTime: number;
  /** Focused target is locked (label holds the reason). */
  locked?: boolean;
  /** Set on the tick a target completes. */
  completedId: string | null;
}

export const HOLD_TIME_BY_RARITY: Record<InteractRarity, number> = {
  common: 0.35,
  uncommon: 0.45,
  rare: 0.6,
  epic: 0.8,
  legendary: 1.0,
  mythic: 1.2,
};

/** A new target must score this much better (lower) to steal focus. */
const HYSTERESIS = 0.12;
/** After completing, ignore the same held press briefly so one hold can't chain-steal. */
const REARM_TIME = 0.25;

export class Interactions {
  private defs = new Map<string, InteractableDef>();
  private focus: InteractableDef | null = null;
  private progress = 0;
  private rearm = 0;
  private needRelease = false;
  readonly state: InteractState = { focusId: null, label: '', color: '#ffd34d', progress: 0, holdTime: 0, locked: false, completedId: null };

  register(def: InteractableDef): () => void {
    this.defs.set(def.id, def);
    return () => this.unregister(def.id);
  }

  unregister(id: string): void {
    this.defs.delete(id);
    if (this.focus?.id === id) this.clearFocus();
  }

  get size(): number {
    return this.defs.size;
  }

  /** External cancel (e.g. PLAYER_CAUGHT). */
  cancel(): void {
    if (this.progress > 0) this.focus?.onProgress?.(0);
    this.progress = 0;
    this.needRelease = true;
  }

  update(dt: number, ctx: InteractContext): InteractState {
    const st = this.state;
    st.completedId = null;
    this.rearm = Math.max(0, this.rearm - dt);
    if (!ctx.held) this.needRelease = false;

    const next = ctx.blocked ? null : this.pickFocus(ctx);
    if (next !== this.focus) {
      if (this.progress > 0) this.focus?.onProgress?.(0);
      this.focus = next;
      if (next?.requirePress && ctx.held && !ctx.pressed) this.needRelease = true;
      this.progress = 0;
    }

    const f = this.focus;
    if (!f) {
      st.locked = false;
      st.focusId = null;
      st.progress = 0;
      st.label = '';
      return st;
    }

    const lockReason = f.locked?.() ?? null;
    st.locked = lockReason !== null;
    if (lockReason !== null) {
      if (f.requirePress && ctx.held) this.needRelease = true;
      st.focusId = f.id;
      st.label = lockReason;
      st.color = '#8a94a6';
      st.holdTime = 0;
      st.progress = 0;
      this.progress = 0;
      return st;
    }
    const hold = Math.max(0, typeof f.holdTime === 'function' ? f.holdTime() : f.holdTime);
    st.focusId = f.id;
    st.label = typeof f.label === 'function' ? f.label() : f.label;
    st.color = (typeof f.color === 'function' ? f.color() : f.color) ?? '#ffd34d';
    st.holdTime = hold;

    const armed = this.rearm <= 0 && !this.needRelease;
    let complete = false;
    if (hold <= 0) {
      complete = armed && ctx.pressed;
    } else if (armed && ctx.held) {
      this.progress = Math.min(1, this.progress + dt / hold);
      f.onProgress?.(this.progress);
      complete = this.progress >= 1;
    } else if (this.progress > 0) {
      // Released early: drain quickly instead of snapping (reads better).
      this.progress = f.requirePress ? 0 : Math.max(0, this.progress - dt * 4);
      f.onProgress?.(this.progress);
    }

    if (complete) {
      st.completedId = f.id;
      this.progress = 0;
      this.rearm = REARM_TIME;
      this.needRelease = hold > 0; // must let go before the next hold
      f.onProgress?.(0);
      f.onComplete();
      // The target may have become unusable (stolen): re-pick next tick.
      this.focus = null;
    }
    st.progress = this.progress;
    return st;
  }

  private score(d: InteractableDef, ctx: InteractContext): number {
    const dx = d.position.x - ctx.x;
    const dz = d.position.z - ctx.z;
    const dist = Math.hypot(dx, dz);
    if (dist > d.radius) return Infinity;
    if (Math.abs(ctx.y - d.position.y) > (d.maxDy ?? 1.8)) return Infinity;
    if (d.canUse && !d.canUse()) return Infinity;
    // Facing term: targets in front are preferred (0 in front … 1 behind).
    const fx = -Math.sin(ctx.yaw);
    const fz = -Math.cos(ctx.yaw);
    const facing = dist > 1e-3 ? (1 - (dx * fx + dz * fz) / dist) * 0.5 : 0;
    return (dist / d.radius) * 0.7 + facing * 0.3 - (d.priority ?? 0) * 0.5;
  }

  private pickFocus(ctx: InteractContext): InteractableDef | null {
    let best: InteractableDef | null = null;
    let bestScore = Infinity;
    for (const d of this.defs.values()) {
      const s = this.score(d, ctx);
      if (s < bestScore) {
        bestScore = s;
        best = d;
      }
    }
    if (!best) return null;
    if (this.focus && this.focus !== best) {
      const cur = this.score(this.focus, ctx);
      // Keep the current target unless the new one is clearly better.
      if (cur !== Infinity && bestScore > cur - HYSTERESIS) return this.focus;
    }
    return best;
  }

  private clearFocus(): void {
    this.focus = null;
    this.progress = 0;
  }
}
