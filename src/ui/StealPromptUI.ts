import type { InteractState } from '../advanced/interact/Interactions';
import { createIcon } from './icons';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RING_RADIUS = 16;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function hexToRgba(color: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return `rgba(255, 211, 77, ${alpha})`;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * Polished chunkier prompt card driven by C6 `Interactions`.
 * Always maintains a single pooled DOM element so only one prompt can ever render.
 */
export class StealPromptUI {
  private el: HTMLDivElement;
  private fillEl: HTMLDivElement;
  private keyWrap: HTMLSpanElement;
  private keyEl: HTMLSpanElement;
  private labelEl: HTMLSpanElement;
  private ringProg: SVGCircleElement;
  private visible = false;
  private lastLabel = '';
  private lastColor = '';
  private lastHoldMode = false;
  private lastProgress = -1;

  constructor(root: HTMLElement = document.body, private keyLabel = 'F') {
    this.el = document.createElement('div');
    this.el.className = 'sd-interact hidden';
    this.el.setAttribute('role', 'status');
    this.el.setAttribute('aria-live', 'polite');

    this.fillEl = document.createElement('div');
    this.fillEl.className = 'sd-interact-fill';

    this.keyWrap = document.createElement('span');
    this.keyWrap.className = 'sd-interact-key-wrap';

    const ringSvg = document.createElementNS(SVG_NS, 'svg');
    ringSvg.setAttribute('class', 'sd-interact-ring');
    ringSvg.setAttribute('viewBox', '0 0 40 40');
    ringSvg.setAttribute('aria-hidden', 'true');

    const track = document.createElementNS(SVG_NS, 'circle');
    track.setAttribute('class', 'sd-interact-ring-track');
    track.setAttribute('cx', '20');
    track.setAttribute('cy', '20');
    track.setAttribute('r', String(RING_RADIUS));

    this.ringProg = document.createElementNS(SVG_NS, 'circle');
    this.ringProg.setAttribute('class', 'sd-interact-ring-prog');
    this.ringProg.setAttribute('cx', '20');
    this.ringProg.setAttribute('cy', '20');
    this.ringProg.setAttribute('r', String(RING_RADIUS));
    this.ringProg.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
    this.ringProg.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;
    ringSvg.append(track, this.ringProg);

    this.keyEl = document.createElement('span');
    this.keyEl.className = 'sd-interact-key';
    this.keyEl.textContent = this.keyLabel;

    this.keyWrap.append(ringSvg, this.keyEl);

    this.labelEl = document.createElement('span');
    this.labelEl.className = 'sd-interact-label';

    this.el.append(this.fillEl, this.keyWrap, this.labelEl);
    root.appendChild(this.el);
  }

  getElement(): HTMLDivElement {
    return this.el;
  }

  isVisible(): boolean {
    return this.visible;
  }

  getLastProgress(): number {
    return Math.max(0, this.lastProgress);
  }

  update(st: InteractState, touchMode: boolean): void {
    const show = st.focusId !== null && !touchMode;
    if (show !== this.visible) {
      this.visible = show;
      this.el.classList.toggle('hidden', !show);
    }
    if (!show) {
      this.lastProgress = 0;
      return;
    }

    const holdMode = st.holdTime > 0 && !st.locked;
    if (st.label !== this.lastLabel || holdMode !== this.lastHoldMode) {
      this.lastLabel = st.label;
      this.lastHoldMode = holdMode;
      const text = st.locked ? st.label : holdMode ? `Hold · ${st.label}` : st.label;
      this.renderLabel(text);
      if (st.locked) {
        this.keyEl.replaceChildren(createIcon('art-lock'));
      } else {
        this.keyEl.textContent = this.keyLabel;
      }
      this.keyWrap.classList.toggle('is-hold', holdMode);
      this.el.classList.toggle('is-locked', Boolean(st.locked));
    }

    if (st.color !== this.lastColor) {
      this.lastColor = st.color;
      this.el.style.borderColor = st.color;
      this.fillEl.style.background = hexToRgba(st.color, 0.28);
      this.ringProg.style.stroke = st.color;
    }

    const p = Math.max(0, Math.min(1, st.progress));
    if (p !== this.lastProgress) {
      this.lastProgress = p;
      this.fillEl.style.width = `${(p * 100).toFixed(1)}%`;
      this.ringProg.style.strokeDashoffset = `${(RING_CIRCUMFERENCE * (1 - p)).toFixed(2)}`;
      this.el.classList.toggle('is-holding', p > 0);
    }
  }

  /**
   * "Hold · Steal · Golden Idol" renders as a small action line over a big target name.
   * The separator stays in the DOM (visually hidden) so textContent reads naturally.
   */
  private renderLabel(text: string): void {
    const cut = text.lastIndexOf(' · ');
    if (cut < 0) {
      this.labelEl.classList.remove('is-split');
      this.labelEl.textContent = text;
      return;
    }
    const verb = document.createElement('span');
    verb.className = 'sd-interact-verb';
    verb.textContent = text.slice(0, cut);
    const sep = document.createElement('span');
    sep.className = 'sr-only';
    sep.textContent = ' · ';
    const target = document.createElement('span');
    target.className = 'sd-interact-target';
    target.textContent = text.slice(cut + 3);
    this.labelEl.classList.add('is-split');
    this.labelEl.replaceChildren(verb, sep, target);
  }

  dispose(): void {
    this.el.remove();
  }
}
