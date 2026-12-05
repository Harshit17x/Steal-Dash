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

export class Toasts {
  private container: HTMLDivElement | null = null;
  private activeItems: Array<{ el: HTMLDivElement; timer: ReturnType<typeof setTimeout> }> = [];

  constructor(parent?: HTMLElement) {
    if (typeof document === 'undefined') return;
    const host = parent ?? document.body;
    this.container = document.createElement('div');
    this.container.className = 'sd-toast-stack';
    this.container.setAttribute('aria-live', 'polite');
    host.appendChild(this.container);
  }

  show(message: string, opts: ToastOptions = {}): void {
    if (!this.container) return;
    const variant: ToastVariant = opts.variant ?? 'info';
    const durationMs = opts.durationMs ?? DEFAULT_DURATION_MS;

    while (this.activeItems.length >= MAX_VISIBLE_TOASTS) {
      const oldest = this.activeItems.shift();
      if (oldest) {
        clearTimeout(oldest.timer);
        oldest.el.remove();
      }
    }

    const el = document.createElement('div');
    el.className = `sd-toast sd-toast--${variant}`;

    if (opts.icon) {
      const iconEl = createIcon(opts.icon);
      iconEl.style.color = VARIANT_ICON_COLOR[variant];
      el.appendChild(iconEl);
    }

    const textEl = document.createElement('span');
    textEl.textContent = message;
    el.appendChild(textEl);

    this.container.appendChild(el);

    const timer = setTimeout(() => {
      this.dismiss(el);
    }, durationMs);

    this.activeItems.push({ el, timer });
  }

  private dismiss(el: HTMLDivElement): void {
    const idx = this.activeItems.findIndex((item) => item.el === el);
    if (idx !== -1) {
      clearTimeout(this.activeItems[idx]!.timer);
      this.activeItems.splice(idx, 1);
    }
    el.classList.add('sd-toast--leaving');
    setTimeout(() => el.remove(), 210);
  }

  clear(): void {
    for (const item of this.activeItems) {
      clearTimeout(item.timer);
      item.el.remove();
    }
    this.activeItems = [];
  }
}
