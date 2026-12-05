import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import { createIcon } from './icons';

interface FloatingEntry {
  el: HTMLDivElement;
  iconEl: SVGSVGElement;
  textEl: HTMLSpanElement;
  active: boolean;
  worldPos: THREE.Vector3;
  age: number;
  duration: number;
  scale: number;
}

export interface WorldLabelItem {
  kind: 'pad' | 'nametag';
  text: string;
  priceText?: string;
  progress?: number;
  affordable?: boolean;
  isVip?: boolean;
  color: string;
  position: THREE.Vector3;
  yOffset?: number;
}

interface PadLabelPoolEntry {
  el: HTMLDivElement;
  ringFg: SVGCircleElement;
  nameEl: HTMLSpanElement;
  priceEl: HTMLSpanElement;
}

interface NameTagPoolEntry {
  el: HTMLDivElement;
  crownEl: SVGSVGElement;
  textEl: HTMLSpanElement;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const POOL_SIZE = 24;
const PAD_LABEL_POOL = 8;
const NAMETAG_POOL = 10;
const PAD_RING_R = 9;
const PAD_RING_CIRC = 2 * Math.PI * PAD_RING_R;

export class FloatingText {
  private pool: FloatingEntry[] = [];
  private padLabels: PadLabelPoolEntry[] = [];
  private nameTags: NameTagPoolEntry[] = [];
  private projected = new THREE.Vector3();

  constructor(private root: HTMLElement, bus: EventBus) {
    for (let i = 0; i < POOL_SIZE; i++) {
      const el = document.createElement('div');
      el.className = 'floating-popup hidden';
      const iconEl = createIcon('coin', 'floating-coin-icon hidden');
      const textEl = document.createElement('span');
      el.append(iconEl, textEl);
      this.root.appendChild(el);
      this.pool.push({
        el,
        iconEl,
        textEl,
        active: false,
        worldPos: new THREE.Vector3(),
        age: 0,
        duration: 1.15,
        scale: 1,
      });
    }

    for (let i = 0; i < PAD_LABEL_POOL; i++) {
      const el = document.createElement('div');
      el.className = 'world-pad-billboard hidden';

      const ringSvg = document.createElementNS(SVG_NS, 'svg');
      ringSvg.setAttribute('class', 'world-pad-ring');
      ringSvg.setAttribute('viewBox', '0 0 24 24');
      ringSvg.setAttribute('aria-hidden', 'true');

      const bg = document.createElementNS(SVG_NS, 'circle');
      bg.setAttribute('class', 'world-pad-ring-bg');
      bg.setAttribute('cx', '12');
      bg.setAttribute('cy', '12');
      bg.setAttribute('r', String(PAD_RING_R));

      const ringFg = document.createElementNS(SVG_NS, 'circle');
      ringFg.setAttribute('class', 'world-pad-ring-fg');
      ringFg.setAttribute('cx', '12');
      ringFg.setAttribute('cy', '12');
      ringFg.setAttribute('r', String(PAD_RING_R));
      ringFg.style.strokeDasharray = `${PAD_RING_CIRC}`;
      ringFg.style.strokeDashoffset = `${PAD_RING_CIRC}`;

      ringSvg.append(bg, ringFg);

      const textWrap = document.createElement('div');
      textWrap.className = 'world-pad-text';
      const nameEl = document.createElement('span');
      nameEl.className = 'world-pad-name';
      const priceEl = document.createElement('span');
      priceEl.className = 'world-pad-price';
      textWrap.append(nameEl, priceEl);

      el.append(ringSvg, textWrap);
      this.root.appendChild(el);
      this.padLabels.push({ el, ringFg, nameEl, priceEl });
    }

    for (let i = 0; i < NAMETAG_POOL; i++) {
      const el = document.createElement('div');
      el.className = 'world-nametag hidden';
      const crownEl = createIcon('crown');
      crownEl.style.color = 'var(--c-gold)';
      crownEl.classList.add('hidden');
      const textEl = document.createElement('span');
      el.append(crownEl, textEl);
      this.root.appendChild(el);
      this.nameTags.push({ el, crownEl, textEl });
    }

    bus.on('FLOATING_TEXT_REQUEST', ({ text, color, position, scale }) => {
      this.spawn(text, color, position.x, position.y, position.z, scale ?? 1);
    });
  }

  spawn(text: string, color: string, x: number, y: number, z: number, scale = 1): void {
    const slot = this.pool.find((item) => !item.active) ?? this.pool[0]!;
    slot.active = true;
    slot.worldPos.set(x, y, z);
    slot.age = 0;
    slot.duration = 1.15;
    slot.scale = scale;
    slot.textEl.textContent = text;
    slot.el.style.color = color;
    const isCash = text.includes('$');
    slot.iconEl.classList.toggle('hidden', !isCash);
    slot.el.classList.remove('hidden');
  }

  update(dt: number, camera: THREE.Camera, worldLabels: readonly WorldLabelItem[]): void {
    const width = window.innerWidth;
    const height = window.innerHeight;

    for (const item of this.pool) {
      if (!item.active) continue;
      item.age += dt;
      if (item.age >= item.duration) {
        item.active = false;
        item.el.classList.add('hidden');
        continue;
      }

      const progress = item.age / item.duration;
      this.projected.set(item.worldPos.x, item.worldPos.y + progress * 1.4, item.worldPos.z);
      this.projected.project(camera);

      if (this.projected.z > 1) {
        item.el.classList.add('hidden');
        continue;
      }

      const sx = (this.projected.x * 0.5 + 0.5) * width;
      const sy = (-this.projected.y * 0.5 + 0.5) * height;
      const opacity = progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3;

      item.el.classList.remove('hidden');
      item.el.style.opacity = opacity.toFixed(2);
      item.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${item.scale})`;
    }

    let padIdx = 0;
    let tagIdx = 0;

    for (const item of worldLabels) {
      this.projected.set(
        item.position.x,
        item.position.y + (item.yOffset ?? 0),
        item.position.z
      );
      const dist = camera.position.distanceTo(this.projected);
      if (dist > 38) continue;

      this.projected.project(camera);
      if (this.projected.z > 1 || Math.abs(this.projected.x) > 1.1 || Math.abs(this.projected.y) > 1.1) {
        continue;
      }

      const sx = (this.projected.x * 0.5 + 0.5) * width;
      const sy = (-this.projected.y * 0.5 + 0.5) * height;

      if (item.kind === 'pad') {
        const slot = this.padLabels[padIdx++];
        if (!slot) continue;
        slot.nameEl.textContent = item.text;
        slot.priceEl.textContent = item.priceText ?? '';
        const prog = Math.max(0, Math.min(1, item.progress ?? 0));
        slot.ringFg.style.strokeDashoffset = `${PAD_RING_CIRC * (1 - prog)}`;
        slot.el.classList.toggle('is-affordable', Boolean(item.affordable));
        slot.el.classList.remove('hidden');
        slot.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      } else {
        const slot = this.nameTags[tagIdx++];
        if (!slot) continue;
        slot.textEl.textContent = item.text;
        slot.el.classList.toggle('world-nametag--vip', Boolean(item.isVip));
        slot.crownEl.classList.toggle('hidden', !item.isVip);
        slot.el.classList.remove('hidden');
        slot.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    }

    for (let i = padIdx; i < this.padLabels.length; i++) {
      this.padLabels[i]!.el.classList.add('hidden');
    }
    for (let i = tagIdx; i < this.nameTags.length; i++) {
      this.nameTags[i]!.el.classList.add('hidden');
    }
  }
}
