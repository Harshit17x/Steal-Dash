import { createIcon, type IconName } from './icons';

export type ToastVariant = 'info' | 'success' | 'gold' | 'danger' | 'purple';

export interface ToastOptions {
  variant?: ToastVariant;
  icon?: IconName;
  durationMs?: number;
}

const DEFAULT_DURATION_MS = 3000;
const MAX_VISIBLE_TOASTS = 4;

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
  private pool: PooledToastSlot[] = [];
  private seqCounter = 0;

  constructor(parent?: HTMLElement) {
    if (typeof document === 'undefined') return;
    const host = parent ?? document.body;
    this.container = document.createElement('div');
    this.container.className = 'sd-toast-stack';
    this.container.setAttribute('aria-live', 'polite');
    host.appendChild(this.container);

    for (let i = 0; i < MAX_VISIBLE_TOASTS; i++) {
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
