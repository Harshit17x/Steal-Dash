import { createIcon, type IconName } from './icons';

export type ToastVariant = 'info' | 'success' | 'gold' | 'danger' | 'purple';

export interface ToastOptions {
  variant?: ToastVariant;
  icon?: IconName;
  durationMs?: number;
  count?: number;
  total?: number;
}

export interface ToastsConfig {
  maxVisible?: number;
}

const DEFAULT_DURATION_MS = 3000;
const MAX_VISIBLE_TOASTS = 4;
const CHIP_TWEEN_MS = 340;

const VARIANT_ICON_COLOR: Record<ToastVariant, string> = {
  info: 'var(--c-primary)',
  success: 'var(--c-cash)',
  gold: 'var(--c-gold)',
  danger: 'var(--c-danger)',
  purple: 'var(--c-purple)',
};

/** Upgrade legacy mono glyph names to their full-colour art equivalents. */
const ART_FOR_ICON: Partial<Record<IconName, IconName>> = {
  check: 'art-check',
  star: 'art-star',
  coin: 'art-coin',
  lock: 'art-lock',
  crown: 'art-crown',
  paw: 'art-paw',
  rebirth: 'art-rebirth',
  shoe: 'art-shoe',
  bolt: 'art-dash',
  moon: 'art-moon',
  sparkles: 'art-aura',
  bag: 'art-bag',
  gear: 'art-cog',
  settings: 'art-cog',
  close: 'art-close',
};

interface PooledToastSlot {
  el: HTMLDivElement;
  iconHost: HTMLSpanElement;
  textEl: HTMLSpanElement;
  active: boolean;
  seq: number;
  timer: ReturnType<typeof setTimeout> | null;
  hideTimer: ReturnType<typeof setTimeout> | null;
}

export class Toasts {
  private container: HTMLDivElement | null = null;
  private bannerEl: HTMLDivElement | null = null;
  private bannerText: HTMLSpanElement | null = null;
  private bannerIcon: HTMLSpanElement | null = null;
  private bannerTimer: ReturnType<typeof setTimeout> | null = null;
  private chipEl: HTMLDivElement | null = null;
  private chipIconEl: HTMLSpanElement | null = null;
  private chipTextEl: HTMLSpanElement | null = null;
  private chipTimer: ReturnType<typeof setTimeout> | null = null;
  private chipTweenRaf: number | null = null;
  private lastChipTotal = 0;
  private chipVisible = false;
  private quiet = false;
  private pool: PooledToastSlot[] = [];
  private seqCounter = 0;

  constructor(parent?: HTMLElement, cfg: ToastsConfig = {}) {
    if (typeof document === 'undefined') return;
    const host = parent ?? document.body;
    const maxVisible = Math.max(1, cfg.maxVisible ?? MAX_VISIBLE_TOASTS);
    this.container = document.createElement('div');
    this.container.className = 'sd-toast-stack';
    this.container.setAttribute('aria-live', 'polite');
    host.appendChild(this.container);

    // V4 D5/AG-1: one P0 banner (top centre) + one batched P2 chip beside cash counter.
    this.bannerEl = document.createElement('div');
    this.bannerEl.className = 'sd-banner hidden';
    this.bannerEl.setAttribute('role', 'status');
    this.bannerIcon = document.createElement('span');
    this.bannerIcon.className = 'sd-banner-icon';
    this.bannerText = document.createElement('span');
    this.bannerText.className = 'sd-banner-text';
    this.bannerEl.append(this.bannerIcon, this.bannerText);
    host.appendChild(this.bannerEl);

    this.chipEl = document.createElement('div');
    this.chipEl.className = 'sd-chip sd-batch-chip hidden';
    this.chipEl.setAttribute('aria-live', 'polite');
    this.chipIconEl = document.createElement('span');
    this.chipIconEl.className = 'sd-chip-icon';
    this.chipTextEl = document.createElement('span');
    this.chipTextEl.className = 'sd-chip-text';
    this.chipEl.append(this.chipIconEl, this.chipTextEl);
    host.appendChild(this.chipEl);

    for (let i = 0; i < maxVisible; i++) {
      const el = document.createElement('div');
      el.className = 'sd-toast-slot hidden';
      const iconHost = document.createElement('span');
      iconHost.className = 'sd-toast-icon hidden';
      const textEl = document.createElement('span');
      el.append(iconHost, textEl);
      this.container.appendChild(el);
      this.pool.push({
        el,
        iconHost,
        textEl,
        active: false,
        seq: 0,
        timer: null,
        hideTimer: null,
      });
    }
  }

  getPoolSize(): number {
    return this.pool.length;
  }

  show(message: string, opts: ToastOptions = {}): void {
    if (!this.container || this.pool.length === 0) return;
    const variant: ToastVariant = opts.variant ?? 'info';
    const durationMs = opts.durationMs ?? DEFAULT_DURATION_MS;

    let slot = this.pool.find((s) => !s.active);
    if (!slot) {
      slot = this.pool.reduce((oldest, cur) => (cur.seq < oldest.seq ? cur : oldest), this.pool[0]!);
    }

    if (slot.timer) clearTimeout(slot.timer);
    if (slot.hideTimer) clearTimeout(slot.hideTimer);

    slot.active = true;
    slot.seq = ++this.seqCounter;
    slot.el.className = `sd-toast sd-toast--${variant}`;

    slot.iconHost.innerHTML = '';
    if (opts.icon) {
      const art = ART_FOR_ICON[opts.icon];
      const iconEl = createIcon(art ?? opts.icon);
      if (!art) iconEl.style.color = VARIANT_ICON_COLOR[variant];
      slot.iconHost.appendChild(iconEl);
      slot.iconHost.classList.remove('hidden');
    } else {
      slot.iconHost.classList.add('hidden');
    }

    slot.textEl.textContent = message;
    this.container.appendChild(slot.el);

    slot.timer = setTimeout(() => {
      this.dismissSlot(slot!);
    }, durationMs);
  }

  /** P0 banner: one at a time, replaces the current one. */
  showBanner(message: string, opts: ToastOptions = {}): void {
    if (!this.bannerEl || !this.bannerText || !this.bannerIcon) return;
    const variant: ToastVariant = opts.variant ?? 'info';
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    this.bannerEl.className = `sd-banner sd-banner--${variant}`;
    this.bannerText.textContent = message;
    this.bannerIcon.innerHTML = '';
    if (opts.icon) {
      this.bannerIcon.appendChild(createIcon(ART_FOR_ICON[opts.icon] ?? opts.icon));
      this.bannerIcon.classList.remove('hidden');
    } else {
      this.bannerIcon.classList.add('hidden');
    }
    this.bannerTimer = setTimeout(() => {
      this.bannerEl?.classList.add('sd-banner--leaving');
      this.bannerTimer = setTimeout(() => this.bannerEl && (this.bannerEl.className = 'sd-banner hidden'), 220);
    }, opts.durationMs ?? DEFAULT_DURATION_MS);
  }

  /** P2 batched chip ("+$1,240 ×6") with smooth count-up tween next to cash counter. */
  showChip(message: string, opts: ToastOptions = {}): void {
    if (!this.chipEl || !this.chipTextEl || !this.chipIconEl) return;
    if (this.chipTimer) clearTimeout(this.chipTimer);
    if (this.chipTweenRaf !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.chipTweenRaf);
      this.chipTweenRaf = null;
    }

    const variant: ToastVariant = opts.variant ?? 'success';
    this.chipEl.className = `sd-chip sd-batch-chip sd-chip--${variant}${this.quiet ? ' is-quiet' : ''}`;
    this.chipIconEl.innerHTML = '';
    const chipIcon: IconName = opts.icon ? (ART_FOR_ICON[opts.icon] ?? opts.icon) : 'art-cash';
    this.chipIconEl.appendChild(createIcon(chipIcon));

    const targetTotal = typeof opts.total === 'number' && Number.isFinite(opts.total) ? opts.total : 0;
    const isCashMsg = /^\+?\$/.test(message);
    if (targetTotal > 0 && isCashMsg && typeof requestAnimationFrame === 'function') {
      const fromTotal = this.chipVisible && this.lastChipTotal < targetTotal ? this.lastChipTotal : 0;
      const spaceIdx = message.indexOf(' ');
      const suffix = spaceIdx >= 0 ? message.slice(spaceIdx) : '';
      const sign = message.startsWith('+') ? '+' : '';
      const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.chipTextEl.textContent = `${sign}${formatChipCash(fromTotal)}${suffix}`;

      const step = () => {
        if (!this.chipTextEl || !this.chipVisible) return;
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const t = Math.min(1, (now - startMs) / CHIP_TWEEN_MS);
        const eased = 1 - Math.pow(1 - t, 3);
        const cur = fromTotal + (targetTotal - fromTotal) * eased;
        this.chipTextEl.textContent = t >= 1 ? message : `${sign}${formatChipCash(cur)}${suffix}`;
        if (t < 1) {
          this.chipTweenRaf = requestAnimationFrame(step);
        } else {
          this.chipTweenRaf = null;
        }
      };
      this.chipTweenRaf = requestAnimationFrame(step);
    } else {
      this.chipTextEl.textContent = message;
    }

    this.chipVisible = true;
    this.lastChipTotal = targetTotal;
    this.chipTimer = setTimeout(() => {
      this.chipVisible = false;
      this.lastChipTotal = 0;
      if (this.chipEl) this.chipEl.className = 'sd-chip sd-batch-chip hidden';
    }, opts.durationMs ?? 2200);
  }

  /** Fade non-critical notifications to 0 within 150 ms; P0 banners remain visible. */
  setQuiet(quiet: boolean): void {
    this.quiet = quiet;
    this.container?.classList.toggle('is-quiet', quiet);
    this.chipEl?.classList.toggle('is-quiet', quiet);
  }

  isQuietState(): boolean {
    return this.quiet;
  }

  private dismissSlot(slot: PooledToastSlot): void {
    if (slot.timer) {
      clearTimeout(slot.timer);
      slot.timer = null;
    }
    slot.el.classList.add('sd-toast--leaving');
    slot.hideTimer = setTimeout(() => {
      slot.active = false;
      slot.hideTimer = null;
      slot.textEl.textContent = '';
      slot.el.className = 'sd-toast-slot hidden';
    }, 210);
  }

  clear(): void {
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    if (this.chipTimer) clearTimeout(this.chipTimer);
    if (this.chipTweenRaf !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.chipTweenRaf);
      this.chipTweenRaf = null;
    }
    this.chipVisible = false;
    this.lastChipTotal = 0;
    if (this.bannerEl) this.bannerEl.className = 'sd-banner hidden';
    if (this.chipEl) this.chipEl.className = 'sd-chip sd-batch-chip hidden';
    for (const slot of this.pool) {
      if (slot.timer) clearTimeout(slot.timer);
      if (slot.hideTimer) clearTimeout(slot.hideTimer);
      slot.timer = null;
      slot.hideTimer = null;
      slot.active = false;
      slot.textEl.textContent = '';
      slot.el.className = 'sd-toast-slot hidden';
    }
  }
}

function formatChipCash(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '$0';
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${Math.floor(value)}`;
}

/** Adapter: NotificationDirector → Toasts DOM. */
export function toastSink(t: Toasts): import('./notify/NotificationDirector').NotificationSink {
  return {
    showBanner: (n) =>
      t.showBanner(n.text, { variant: n.variant, icon: n.icon, durationMs: n.durationSec * 1000, count: n.count }),
    showToast: (n) =>
      t.show(n.text, { variant: n.variant, icon: n.icon, durationMs: n.durationSec * 1000, count: n.count }),
    showChip: (n) =>
      t.showChip(n.text, {
        variant: n.variant,
        icon: n.icon,
        durationMs: n.durationSec * 1000,
        count: n.count,
        total: n.total,
      }),
  };
}
