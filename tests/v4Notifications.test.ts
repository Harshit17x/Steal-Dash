import { describe, expect, it, vi } from 'vitest';
import { NotificationDirector, type NotificationSink, type ShownNotification } from '../src/ui/notify/NotificationDirector';
import { Toasts, toastSink } from '../src/ui/Toasts';
import { NotificationLog } from '../src/ui/NotificationLog';
import { injectIconSprite } from '../src/ui/icons';

function rec() {
  const banners: ShownNotification[] = [];
  const toasts: ShownNotification[] = [];
  const chips: (ShownNotification & { total: number })[] = [];
  const sink: NotificationSink = {
    showBanner: (n) => banners.push(n),
    showToast: (n) => toasts.push(n),
    showChip: (n) => chips.push(n),
  };
  return { sink, banners, toasts, chips };
}

describe('V4 D5 NotificationDirector', () => {
  it('caps visible toasts at 2 and queues the rest', () => {
    const r = rec();
    const d = new NotificationDirector(r.sink);
    for (let i = 0; i < 5; i++) d.notify({ key: `k${i}`, priority: 1, text: `T${i}` });
    expect(r.toasts.length).toBe(2);
    expect(d.visibleCounts().toasts).toBe(2);
    d.update(3.1); // first two expire
    expect(r.toasts.length).toBe(4);
    d.update(3.1);
    expect(r.toasts.map((t) => t.text)).toEqual(['T0', 'T1', 'T2', 'T3', 'T4']);
  });

  it('coalesces the same key and applies a per-key cooldown', () => {
    const r = rec();
    const d = new NotificationDirector(r.sink, { maxToasts: 1 });
    d.notify({ key: 'a', priority: 1, text: 'A' });
    d.notify({ key: 'b', priority: 1, text: 'B' });
    d.notify({ key: 'b', priority: 1, text: 'B' });
    d.notify({ key: 'b', priority: 1, text: 'B' });
    d.update(3.1);
    expect(r.toasts.map((t) => t.text)).toEqual(['A', 'B ×3']);
    // 'a' again inside the 8 s cooldown → logged only.
    d.notify({ key: 'a', priority: 1, text: 'A' });
    d.update(3.1);
    expect(r.toasts.length).toBe(2);
    expect(d.getLog().some((e) => e.key === 'a' && e.count >= 1)).toBe(true);
  });

  it('batches P2 events into one chip with a running total', () => {
    const r = rec();
    const d = new NotificationDirector(r.sink);
    for (let i = 0; i < 6; i++) {
      d.notify({ key: 'cash', priority: 2, text: 'Cash', value: 100, format: (t, n) => `+$${t} ×${n}` });
      d.update(0.2);
    }
    expect(r.chips.length).toBe(0); // still inside the coalesce window
    d.update(1.6);
    expect(r.chips.length).toBe(1);
    expect(r.chips[0]!.text).toBe('+$600 ×6');
    expect(r.chips[0]!.total).toBe(600);
  });

  it('P3 goes to the log only', () => {
    const r = rec();
    const d = new NotificationDirector(r.sink);
    d.notify({ key: 'x', priority: 3, text: 'quiet info' });
    d.update(5);
    expect(r.toasts.length + r.banners.length + r.chips.length).toBe(0);
    expect(d.getLog().length).toBe(1);
  });

  it('quiet mode defers P1/P2 but always shows P0 banners', () => {
    const r = rec();
    const d = new NotificationDirector(r.sink);
    d.setQuiet('chase', true);
    d.notify({ key: 'q', priority: 1, text: 'Quest done' });
    d.notify({ key: 'c', priority: 2, text: 'Coins', value: 5 });
    d.notify({ key: 'caught', priority: 0, text: 'Dropped it!' });
    d.update(2);
    expect(r.banners.map((b) => b.text)).toEqual(['Dropped it!']);
    expect(r.toasts.length).toBe(0);
    expect(r.chips.length).toBe(0);
    d.setQuiet('chase', false);
    d.update(0.1);
    expect(r.toasts.map((t) => t.text)).toEqual(['Quest done']);
    expect(r.chips.length).toBe(1);
  });

  it('drops stale P2 batches deferred by a long quiet period', () => {
    const r = rec();
    const d = new NotificationDirector(r.sink);
    d.setQuiet('course', true);
    d.notify({ key: 'c', priority: 2, text: 'Coins', value: 5 });
    d.update(11);
    d.setQuiet('course', false);
    d.update(0.1);
    expect(r.chips.length).toBe(0);
  });

  it('banners queue one at a time and count toward popups/min', () => {
    const r = rec();
    const d = new NotificationDirector(r.sink);
    d.notify({ key: 'p1', priority: 0, text: 'One' });
    d.notify({ key: 'p2', priority: 0, text: 'Two' });
    expect(r.banners.length).toBe(1);
    d.update(3.3);
    expect(r.banners.length).toBe(2);
    expect(d.popupsLastMinute()).toBe(2);
    d.update(61);
    expect(d.popupsLastMinute()).toBe(0);
  });

  it('tracks unread important entries for the bell', () => {
    const d = new NotificationDirector(rec().sink);
    let fired = 0;
    d.on('logged', () => fired++);
    d.notify({ key: 'a', priority: 1, text: 'A' });
    d.notify({ key: 'b', priority: 3, text: 'B' });
    expect(d.unreadCount).toBe(1);
    d.markRead();
    expect(d.unreadCount).toBe(0);
    expect(fired).toBe(3);
  });
});

describe('V4 AG-1 Toasts UI weights, quiet mode & NotificationLog panel', () => {
  it('caps P1 toasts at 2 when configured for V4, keeps P0 banner visible in quiet mode, and fades non-P0 elements', () => {
    document.body.innerHTML = '';
    vi.useFakeTimers();
    injectIconSprite();
    expect(document.getElementById('sd-icon-art-bell')).not.toBeNull();
    expect(document.getElementById('sd-icon-art-shield')).not.toBeNull();
    expect(document.getElementById('sd-icon-ill-vault-house')).not.toBeNull();

    const host = document.createElement('div');
    document.body.appendChild(host);
    const toasts = new Toasts(host, { maxVisible: 2 });
    const director = new NotificationDirector(toastSink(toasts));
    director.on('quiet', () => toasts.setQuiet(director.isQuiet));

    director.notify({ key: 'p0', priority: 0, text: 'RAID ALERT!', variant: 'danger', icon: 'art-alert' });
    director.notify({ key: 'p1_a', priority: 1, text: 'First toast', variant: 'info', icon: 'art-star' });
    director.notify({ key: 'p1_b', priority: 1, text: 'Second toast', variant: 'gold', icon: 'art-star' });
    director.notify({ key: 'p1_c', priority: 1, text: 'Queued toast', variant: 'success', icon: 'art-check' });
    for (let i = 0; i < 6; i++) {
      director.notify({
        key: 'cash',
        priority: 2,
        text: 'Cash',
        value: 200,
        variant: 'success',
        format: (t, n) => `+$${t} ×${n}`,
      });
    }
    director.update(2.0);
    vi.advanceTimersByTime(400);

    expect(host.querySelectorAll('.sd-toast').length).toBe(2);
    expect(host.querySelector('.sd-banner:not(.hidden)')?.textContent).toContain('RAID ALERT!');
    expect(host.querySelector('.sd-batch-chip:not(.hidden)')?.textContent).toContain('+$1200 ×6');

    director.setQuiet('chase', true);
    expect(host.querySelector('.sd-toast-stack')?.classList.contains('is-quiet')).toBe(true);
    expect(host.querySelector('.sd-batch-chip')?.classList.contains('is-quiet')).toBe(true);
    expect(host.querySelector('.sd-banner')?.classList.contains('is-quiet')).toBe(false);

    vi.useRealTimers();
  });

  it('bell displays unread dot, clears on open, and groups up to 50 entries by type', () => {
    document.body.innerHTML = '';
    const host = document.createElement('div');
    document.body.appendChild(host);
    const toasts = new Toasts(host, { maxVisible: 2 });
    const director = new NotificationDirector(toastSink(toasts));
    const changes: boolean[] = [];
    const log = new NotificationLog(host, director, { onOpenChange: open => changes.push(open) });
    host.appendChild(log.bellEl);

    director.notify({ key: 'b1', priority: 0, text: 'Rebirth Unlocked!', variant: 'purple' });
    director.notify({ key: 't1', priority: 1, text: 'Quest Complete', variant: 'gold' });
    director.notify({ key: 'c1', priority: 2, text: '+$400', value: 400 });
    director.notify({ key: 'f1', priority: 3, text: 'Rival entered plaza' });

    expect(log.bellEl.querySelector('.hud-bell-dot')?.classList.contains('hidden')).toBe(false);
    expect(log.bellEl.querySelector('.hud-bell-dot')?.textContent).toBe('2');

    log.bellEl.click();
    expect(log.isOpen()).toBe(true);
    expect(log.bellEl.querySelector('.hud-bell-dot')?.classList.contains('hidden')).toBe(true);
    expect(log.panelBackdrop.querySelectorAll('.sd-notify-group').length).toBe(4);
    expect(log.panelBackdrop.querySelectorAll('.sd-notify-row').length).toBe(4);

    // Filter to Critical Alerts only.
    (log.panelBackdrop.querySelector('.sd-notify-tab[data-filter="0"]') as HTMLButtonElement).click();
    expect(log.panelBackdrop.querySelectorAll('.sd-notify-row').length).toBe(1);
    expect(log.panelBackdrop.textContent).toContain('Rebirth Unlocked!');

    const close = log.panelBackdrop.querySelector<HTMLButtonElement>('.sd-close-btn')!;
    close.click();
    expect(log.bellEl.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(log.bellEl);
    log.bellEl.click();
    expect(document.activeElement).toBe(close);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(log.isOpen()).toBe(false);
    log.bellEl.click();
    log.panelBackdrop.click();
    expect(log.panelBackdrop.classList.contains('hidden')).toBe(true);
    expect(changes).toEqual([true, false, true, false, true, false]);
    log.dispose();
  });
});
