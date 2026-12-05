/**
 * V4 D5 — Notification Director (contract K4).
 *
 * Every player-facing popup goes through `notify()`. The director decides
 * *whether*, *when* and *how* it is shown so the screen never fills up:
 *
 *  - P0 critical  → banner (one at a time, queued, ignores quiet mode)
 *  - P1 important → toast (max `maxToasts` visible, queued by priority/age)
 *  - P2 minor     → batched into one HUD chip per key ("+$1,240 ×6")
 *  - P3 ambient   → log only
 *
 * Rules (research: bugnet notification articles, Courier notification-center
 * guide): coalesce the same key inside `coalesceSec`, per-key cooldown,
 * "quiet mode" while the player is in danger (chased / in a parkour course /
 * cracking a cage) that defers P1/P2 until safe, stale entries expire, and
 * everything is mirrored to a log the UI can show behind a bell icon.
 *
 * Pure logic + a sink interface → unit-testable without the DOM. Time comes
 * from `update(dt)` (game clock), never from Date.now().
 */
import type { IconName } from '../icons';
import type { ToastVariant } from '../Toasts';

export type NotifyPriority = 0 | 1 | 2 | 3;

export interface NotifyInput {
  /** Coalescing key. Same key inside the window merges instead of stacking. */
  key: string;
  priority: NotifyPriority;
  text: string;
  icon?: IconName;
  variant?: ToastVariant;
  /** Numeric amount for P2 batching (summed per key). */
  value?: number;
  /** P2 chip label from the running total + count. Default: `text ×count`. */
  format?: (total: number, count: number) => string;
}

export interface ShownNotification {
  key: string;
  priority: NotifyPriority;
  text: string;
  icon?: IconName;
  variant: ToastVariant;
  /** How many events were merged into this one. */
  count: number;
  durationSec: number;
}

export interface NotificationLogEntry {
  key: string;
  priority: NotifyPriority;
  text: string;
  icon?: IconName;
  variant: ToastVariant;
  /** Game-clock seconds. */
  t: number;
  count: number;
}

/** Where shown notifications go (DOM in the game, a recorder in tests). */
export interface NotificationSink {
  showBanner(n: ShownNotification): void;
  showToast(n: ShownNotification): void;
  showChip(n: ShownNotification & { total: number }): void;
}

export type QuietReason = 'chase' | 'course' | 'crack' | 'title' | 'modal';

export interface NotificationDirectorOptions {
  maxToasts?: number;
  coalesceSec?: number;
  cooldownSec?: number;
  /** P2 batches older than this (deferred by quiet mode) are dropped. */
  staleP2Sec?: number;
  /** P1 entries waiting longer than this are dropped (still logged). */
  staleP1Sec?: number;
  toastSec?: number;
  bannerSec?: number;
  chipSec?: number;
  logSize?: number;
}

interface Pending {
  input: NotifyInput;
  count: number;
  total: number;
  firstAt: number;
  lastAt: number;
}

interface Visible {
  key: string;
  until: number;
}

export type NotificationEvent = 'logged' | 'quiet';

export class NotificationDirector {
  private t = 0;
  private readonly o: Required<NotificationDirectorOptions>;
  private bannerQueue: Pending[] = [];
  private toastQueue: Pending[] = [];
  private chipBuckets = new Map<string, Pending>();
  private banner: Visible | null = null;
  private toasts: Visible[] = [];
  private chip: Visible | null = null;
  private lastShownAt = new Map<string, number>();
  private quiet = new Set<QuietReason>();
  private log: NotificationLogEntry[] = [];
  private shownTimes: number[] = [];
  private listeners: { ev: NotificationEvent; fn: () => void }[] = [];
  private unread = 0;

  constructor(private sink: NotificationSink, opts: NotificationDirectorOptions = {}) {
    this.o = {
      maxToasts: opts.maxToasts ?? 2,
      coalesceSec: opts.coalesceSec ?? 1.5,
      cooldownSec: opts.cooldownSec ?? 8,
      staleP2Sec: opts.staleP2Sec ?? 10,
      staleP1Sec: opts.staleP1Sec ?? 30,
      toastSec: opts.toastSec ?? 3,
      bannerSec: opts.bannerSec ?? 3.2,
      chipSec: opts.chipSec ?? 2.2,
      logSize: opts.logSize ?? 50,
    };
  }

  // ---------------------------------------------------------------- input

  notify(input: NotifyInput): void {
    this.pushLog(input);
    if (input.priority === 3) return;

    if (input.priority === 2) {
      const b = this.chipBuckets.get(input.key);
      if (b) {
        b.count++;
        b.total += input.value ?? 0;
        b.lastAt = this.t;
        b.input = { ...b.input, text: input.text, format: input.format ?? b.input.format };
      } else {
        this.chipBuckets.set(input.key, { input, count: 1, total: input.value ?? 0, firstAt: this.t, lastAt: this.t });
      }
      return;
    }

    const queue = input.priority === 0 ? this.bannerQueue : this.toastQueue;
    // Coalesce: same key already waiting → merge.
    const waiting = queue.find((p) => p.input.key === input.key);
    if (waiting && this.t - waiting.lastAt <= this.o.coalesceSec * 4) {
      waiting.count++;
      waiting.lastAt = this.t;
      waiting.input = input;
      return;
    }
    // Same key shown very recently → drop (already logged). P0 always passes.
    if (input.priority === 1) {
      const last = this.lastShownAt.get(input.key);
      if (last !== undefined && this.t - last < this.o.cooldownSec) return;
    }
    queue.push({ input, count: 1, total: input.value ?? 0, firstAt: this.t, lastAt: this.t });
    this.pump();
  }

  /** Turn a quiet reason on/off. Quiet while any reason is set. */
  setQuiet(reason: QuietReason, on: boolean): void {
    const before = this.quiet.size > 0;
    if (on) this.quiet.add(reason);
    else this.quiet.delete(reason);
    const after = this.quiet.size > 0;
    if (before !== after) {
      this.emit('quiet');
      if (!after) this.pump();
    }
  }

  get isQuiet(): boolean {
    return this.quiet.size > 0;
  }

  // ---------------------------------------------------------------- clock

  update(dt: number): void {
    this.t += Math.max(0, dt);
    if (this.banner && this.t >= this.banner.until) this.banner = null;
    this.toasts = this.toasts.filter((v) => this.t < v.until);
    if (this.chip && this.t >= this.chip.until) this.chip = null;
    // Expire stale waiting entries.
    this.toastQueue = this.toastQueue.filter((p) => this.t - p.firstAt <= this.o.staleP1Sec);
    for (const [k, b] of this.chipBuckets) if (this.t - b.firstAt > this.o.staleP2Sec) this.chipBuckets.delete(k);
    this.pump();
  }

  // ---------------------------------------------------------------- query

  getLog(): readonly NotificationLogEntry[] {
    return this.log;
  }

  get unreadCount(): number {
    return this.unread;
  }

  markRead(): void {
    this.unread = 0;
    this.emit('logged');
  }

  /** Visible popups started in the last 60 s of game time (telemetry). */
  popupsLastMinute(): number {
    const from = this.t - 60;
    while (this.shownTimes.length && this.shownTimes[0]! < from) this.shownTimes.shift();
    return this.shownTimes.length;
  }

  visibleCounts(): { banner: number; toasts: number; chip: number } {
    return { banner: this.banner ? 1 : 0, toasts: this.toasts.length, chip: this.chip ? 1 : 0 };
  }

  on(ev: NotificationEvent, fn: () => void): () => void {
    const entry = { ev, fn };
    this.listeners.push(entry);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== entry);
    };
  }

  // ---------------------------------------------------------------- internals

  private pump(): void {
    // P0 banners ignore quiet mode.
    if (!this.banner && this.bannerQueue.length > 0) {
      const p = this.bannerQueue.shift()!;
      this.banner = { key: p.input.key, until: this.t + this.o.bannerSec };
      this.lastShownAt.set(p.input.key, this.t);
      this.shownTimes.push(this.t);
      this.sink.showBanner(this.toShown(p, this.o.bannerSec));
    }
    if (this.isQuiet) return;

    while (this.toasts.length < this.o.maxToasts && this.toastQueue.length > 0) {
      const p = this.toastQueue.shift()!;
      // Don't show a duplicate of a toast that is still on screen: extend it instead.
      const vis = this.toasts.find((v) => v.key === p.input.key);
      if (vis) {
        vis.until = this.t + this.o.toastSec;
        this.sink.showToast(this.toShown(p, this.o.toastSec));
        continue;
      }
      this.toasts.push({ key: p.input.key, until: this.t + this.o.toastSec });
      this.lastShownAt.set(p.input.key, this.t);
      this.shownTimes.push(this.t);
      this.sink.showToast(this.toShown(p, this.o.toastSec));
    }

    // P2: flush the oldest bucket whose coalesce window has closed.
    if (!this.chip) {
      let best: Pending | null = null;
      for (const b of this.chipBuckets.values()) {
        if (this.t - b.lastAt < this.o.coalesceSec && this.t - b.firstAt < this.o.coalesceSec * 3) continue;
        if (!best || b.firstAt < best.firstAt) best = b;
      }
      if (best) {
        this.chipBuckets.delete(best.input.key);
        this.chip = { key: best.input.key, until: this.t + this.o.chipSec };
        this.shownTimes.push(this.t);
        const text = best.input.format ? best.input.format(best.total, best.count) : best.count > 1 ? `${best.input.text} ×${best.count}` : best.input.text;
        this.sink.showChip({ ...this.toShown(best, this.o.chipSec), text, total: best.total });
      }
    }
  }

  private toShown(p: Pending, durationSec: number): ShownNotification {
    const text = p.count > 1 && p.input.priority !== 2 ? `${p.input.text} ×${p.count}` : p.input.text;
    return {
      key: p.input.key,
      priority: p.input.priority,
      text,
      icon: p.input.icon,
      variant: p.input.variant ?? 'info',
      count: p.count,
      durationSec,
    };
  }

  private pushLog(input: NotifyInput): void {
    const last = this.log[this.log.length - 1];
    if (last && last.key === input.key && last.text === input.text && this.t - last.t <= this.o.coalesceSec) {
      last.count++;
      last.t = this.t;
    } else {
      this.log.push({ key: input.key, priority: input.priority, text: input.text, icon: input.icon, variant: input.variant ?? 'info', t: this.t, count: 1 });
      if (this.log.length > this.o.logSize) this.log.shift();
    }
    if (input.priority <= 1) this.unread++;
    this.emit('logged');
  }

  private emit(ev: NotificationEvent): void {
    for (const l of this.listeners) if (l.ev === ev) l.fn();
  }
}
