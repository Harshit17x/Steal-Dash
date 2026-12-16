import { createIcon, type IconName } from './icons';
import type {
  NotificationDirector,
  NotificationLogEntry,
  NotifyPriority,
} from './notify/NotificationDirector';
import type { ToastVariant } from './Toasts';

export type LogFilter = 'all' | NotifyPriority;

const PRIORITY_GROUPS: ReadonlyArray<{
  priority: NotifyPriority;
  label: string;
  defaultIcon: IconName;
}> = [
  { priority: 0, label: 'Critical Alerts', defaultIcon: 'art-alert' },
  { priority: 1, label: 'Updates', defaultIcon: 'art-star' },
  { priority: 2, label: 'Rewards', defaultIcon: 'art-cash' },
  { priority: 3, label: 'Activity Feed', defaultIcon: 'art-check' },
];

const VARIANT_LABEL_DEFAULT_ICON: Record<ToastVariant, IconName> = {
  info: 'art-check',
  success: 'art-cash',
  gold: 'art-star',
  danger: 'art-alert',
  purple: 'art-gem',
};

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

export interface NotificationLogOptions {
  bellHost?: HTMLElement;
  onOpenChange?: (open: boolean) => void;
}

/**
 * AG-1 Notification Bell + Grouped Activity Log Drawer (last 50 entries).
 */
export class NotificationLog {
  readonly bellEl: HTMLButtonElement;
  readonly panelBackdrop: HTMLDivElement;

  private dotEl: HTMLSpanElement;
  private filterTabsEl: HTMLDivElement;
  private listEl: HTMLDivElement;
  private countEl: HTMLSpanElement;
  private filter: LogFilter = 'all';
  private openState = false;
  private unsubLogged: () => void;
  private onKeyDown: (e: KeyboardEvent) => void;

  constructor(
    private host: HTMLElement,
    private notifier: NotificationDirector,
    private opts: NotificationLogOptions = {}
  ) {
    this.bellEl = document.createElement('button');
    this.bellEl.type = 'button';
    this.bellEl.className = 'hud-top-btn hud-bell-btn';
    this.bellEl.setAttribute('aria-label', 'Notifications');
    this.bellEl.title = 'Notifications';
    this.bellEl.setAttribute('aria-expanded', 'false');
    this.bellEl.setAttribute('aria-haspopup', 'dialog');

    this.dotEl = document.createElement('span');
    this.dotEl.className = 'hud-bell-dot hidden';
    this.dotEl.setAttribute('aria-hidden', 'true');
    this.bellEl.append(createIcon('art-bell'), this.dotEl);
    this.bellEl.addEventListener('click', () => this.toggle());

    if (opts.bellHost) {
      opts.bellHost.appendChild(this.bellEl);
    }

    this.panelBackdrop = document.createElement('div');
    this.panelBackdrop.className = 'sd-notify-backdrop hidden';
    this.panelBackdrop.addEventListener('click', (e) => {
      if (e.target === this.panelBackdrop) this.close();
    });

    const panel = document.createElement('div');
    panel.className = 'sd-panel sd-notify-panel sd-pop-in';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', 'Notification Log');

    const header = document.createElement('div');
    header.className = 'sd-panel-header sd-notify-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'sd-panel-title';
    titleWrap.append(createIcon('art-bell'), document.createTextNode('Notifications'));

    const headerRight = document.createElement('div');
    headerRight.className = 'sd-notify-header-right';
    this.countEl = document.createElement('span');
    this.countEl.className = 'sd-notify-count';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'sd-close-btn';
    closeBtn.setAttribute('aria-label', 'Close Notification Log');
    closeBtn.appendChild(createIcon('close'));
    closeBtn.addEventListener('click', () => this.close());

    headerRight.append(this.countEl, closeBtn);
    header.append(titleWrap, headerRight);

    this.filterTabsEl = document.createElement('div');
    this.filterTabsEl.className = 'sd-notify-tabs';

    this.listEl = document.createElement('div');
    this.listEl.className = 'sd-panel-body sd-notify-list';

    panel.append(header, this.filterTabsEl, this.listEl);
    this.panelBackdrop.appendChild(panel);
    this.host.appendChild(this.panelBackdrop);

    let handlingLog = false;
    this.unsubLogged = this.notifier.on('logged', () => {
      if (handlingLog) return;
      handlingLog = true;
      try {
        if (this.openState && this.notifier.unreadCount > 0) {
          this.notifier.markRead();
        }
        this.syncUnread();
        if (this.openState) {
          this.renderPanel();
        }
      } finally {
        handlingLog = false;
      }
    });

    this.onKeyDown = (e: KeyboardEvent) => {
      if (!this.openState) return;
      if (e.key === 'Tab') {
        const last = this.filterTabsEl.lastElementChild as HTMLButtonElement;
        if (e.shiftKey && document.activeElement === closeBtn) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          closeBtn.focus();
        }
      }
      if (e.code === 'Escape' || e.key === 'Escape') {
        this.close();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown);
    }

    this.syncUnread();
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    if (this.openState) return;
    this.openState = true;
    this.notifier.markRead();
    this.syncUnread();
    this.renderPanel();
    this.panelBackdrop.classList.remove('hidden');
    this.bellEl.setAttribute('aria-expanded', 'true');
    this.opts.onOpenChange?.(true);
    this.panelBackdrop.querySelector<HTMLButtonElement>('.sd-close-btn')?.focus();
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.panelBackdrop.classList.add('hidden');
    this.bellEl.setAttribute('aria-expanded', 'false');
    this.opts.onOpenChange?.(false);
    this.bellEl.focus({ preventScroll: true });
  }

  toggle(): void {
    if (this.openState) this.close();
    else this.open();
  }

  setFilter(filter: LogFilter): void {
    this.filter = filter;
    if (!this.openState) return;
    this.renderPanel();
    this.listEl.scrollTop = 0;
    this.filterTabsEl.querySelector<HTMLButtonElement>('.is-active')?.focus();
  }

  syncUnread(): void {
    const unread = this.notifier.unreadCount;
    if (unread > 0) {
      this.dotEl.textContent = unread > 9 ? '9+' : String(unread);
      this.dotEl.classList.remove('hidden');
      this.bellEl.classList.add('has-unread');
    } else {
      this.dotEl.textContent = '';
      this.dotEl.classList.add('hidden');
      this.bellEl.classList.remove('has-unread');
    }
  }

  private renderPanel(): void {
    const all = this.notifier.getLog().slice(-50);
    this.countEl.textContent = `${all.length}/50`;

    this.filterTabsEl.replaceChildren();
    const tabs = ['All', 'Alerts', 'Updates', 'Gains', 'Feed'];
    for (const [index, label] of tabs.entries()) {
      const id = index ? index - 1 : 'all';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sd-notify-tab ${this.filter === id ? 'is-active' : ''}`;
      btn.setAttribute('data-filter', String(id));
      btn.textContent = label;
      btn.setAttribute('aria-pressed', String(this.filter === id));
      btn.addEventListener('click', () => this.setFilter(id as LogFilter));
      this.filterTabsEl.appendChild(btn);
    }

    // Group entries by type (P0..P3) with newest entries first inside each group.
    this.listEl.innerHTML = '';
    const groupsToShow =
      this.filter === 'all'
        ? PRIORITY_GROUPS
        : PRIORITY_GROUPS.filter((g) => g.priority === this.filter);

    let totalRendered = 0;
    for (const group of groupsToShow) {
      const items = all.filter((e) => e.priority === group.priority).reverse();
      if (items.length === 0) continue;
      totalRendered += items.length;

      const sec = document.createElement('section');
      sec.className = `sd-notify-group sd-notify-group--p${group.priority}`;

      const heading = document.createElement('div');
      heading.className = 'sd-notify-group-title';
      const titleSpan = document.createElement('span');
      titleSpan.textContent = group.label;
      const numSpan = document.createElement('span');
      numSpan.className = 'sd-notify-group-count';
      numSpan.textContent = String(items.length);
      heading.append(titleSpan, numSpan);
      sec.appendChild(heading);

      for (const entry of items) {
        sec.appendChild(this.renderRow(entry, group.defaultIcon));
      }
      this.listEl.appendChild(sec);
    }

    if (totalRendered === 0) {
      const empty = document.createElement('div');
      empty.className = 'sd-notify-empty';
      empty.textContent = 'No notifications recorded yet.';
      this.listEl.appendChild(empty);
    }
  }

  private renderRow(
    entry: NotificationLogEntry,
    defaultIcon: IconName
  ): HTMLDivElement {
    const row = document.createElement('div');
    row.className = `sd-notify-row sd-notify-row--${entry.variant}`;

    const iconWrap = document.createElement('span');
    iconWrap.className = 'sd-notify-row-icon';
    const iconName = entry.icon ?? VARIANT_LABEL_DEFAULT_ICON[entry.variant] ?? defaultIcon;
    iconWrap.appendChild(createIcon(iconName));

    const body = document.createElement('div');
    body.className = 'sd-notify-row-body';
    const text = document.createElement('span');
    text.className = 'sd-notify-row-text';
    text.textContent = entry.text;
    body.appendChild(text);

    if (entry.count > 1) {
      const count = document.createElement('span');
      count.className = 'sd-notify-row-mult';
      count.textContent = `×${entry.count}`;
      body.appendChild(count);
    }

    const meta = document.createElement('div');
    meta.className = 'sd-notify-row-meta';
    const timeEl = document.createElement('span');
    timeEl.className = 'sd-notify-row-time';
    timeEl.textContent = formatClock(entry.t);
    meta.append(timeEl);

    row.append(iconWrap, body, meta);
    return row;
  }

  dispose(): void {
    this.close();
    this.unsubLogged();
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
    }
    this.bellEl.remove();
    this.panelBackdrop.remove();
  }
}
