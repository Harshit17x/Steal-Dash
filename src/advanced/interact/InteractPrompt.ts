/**
 * Minimal on-screen prompt for the focused interactable: "[F] Steal · Golden Idol"
 * with a fill bar for hold progress. Placeholder look — Antigravity's A4 restyles
 * it (classes: .sd-interact, .sd-interact-key, .sd-interact-label, .sd-interact-fill).
 */
import type { InteractState } from './Interactions';

export class InteractPrompt {
  private el: HTMLDivElement;
  private keyEl: HTMLSpanElement;
  private labelEl: HTMLSpanElement;
  private fillEl: HTMLDivElement;
  private lastLabel = '';
  private lastColor = '';
  private visible = false;

  constructor(root: HTMLElement = document.body, private keyLabel = 'F') {
    this.el = document.createElement('div');
    this.el.className = 'sd-interact';
    this.el.style.cssText =
      'position:fixed;left:50%;bottom:22%;transform:translateX(-50%);z-index:55;display:none;' +
      'align-items:center;gap:10px;padding:8px 16px 8px 8px;border-radius:14px;overflow:hidden;' +
      'background:rgba(20,26,40,.86);color:#fff;border:3px solid #ffd34d;box-shadow:0 5px 0 rgba(0,0,0,.35);' +
      'font:700 17px/1 "Fredoka","Lilita One",system-ui,sans-serif;pointer-events:none;white-space:nowrap';
    this.fillEl = document.createElement('div');
    this.fillEl.className = 'sd-interact-fill';
    this.fillEl.style.cssText =
      'position:absolute;left:0;top:0;bottom:0;width:0;background:rgba(255,211,77,.28);transition:width 50ms linear';
    this.keyEl = document.createElement('span');
    this.keyEl.className = 'sd-interact-key';
    this.keyEl.style.cssText =
      'position:relative;display:inline-grid;place-items:center;min-width:30px;height:30px;padding:0 6px;border-radius:8px;' +
      'background:#fff;color:#1d2433;font-size:16px;box-shadow:0 3px 0 #9aa3b5';
    this.labelEl = document.createElement('span');
    this.labelEl.className = 'sd-interact-label';
    this.labelEl.style.position = 'relative';
    this.el.append(this.fillEl, this.keyEl, this.labelEl);
    root.appendChild(this.el);
  }

  update(st: InteractState, touchMode: boolean): void {
    const show = st.focusId !== null && !touchMode; // touch uses the big mobile button instead
    if (show !== this.visible) {
      this.visible = show;
      this.el.style.display = show ? 'flex' : 'none';
    }
    if (!show) return;
    if (st.label !== this.lastLabel) {
      this.lastLabel = st.label;
      this.labelEl.textContent = st.label;
      this.keyEl.textContent = st.locked ? '🔒' : st.holdTime > 0 ? `Hold ${this.keyLabel}` : this.keyLabel;
    }
    if (st.color !== this.lastColor) {
      this.lastColor = st.color;
      this.el.style.borderColor = st.color;
      this.fillEl.style.background = hexToRgba(st.color, 0.3);
    }
    this.fillEl.style.width = `${(st.progress * 100).toFixed(1)}%`;
  }

  dispose(): void {
    this.el.remove();
  }
}

function hexToRgba(color: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return `rgba(255,211,77,${a})`;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
