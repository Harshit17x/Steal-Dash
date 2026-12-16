import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import { popupArt, worldLabelArt, zoneBadgeFor } from './art';
import { createIcon, type IconName } from './icons';

/**
 * In-world ("3D") UI: floating popups (+$ cash, guard "!"/"?"), pad / stall billboards and
 * name tags, projected from world space onto a DOM overlay.
 *
 * Readability rules:
 *  - Every label is a pill with an ink outline + soft shadow and an icon badge per kind.
 *  - Distance drives scale and opacity; far pads collapse to a compact (name-only) form.
 *  - Screen-space declutter: overlapping labels are stacked upward (nearest wins) or faded,
 *    and offsets/opacity are eased per label identity so nothing jitters or pops.
 *  - No blinking; pulses stay < 1 Hz and stop under body.sd-reduce-flashing.
 */

interface FloatingEntry {
  el: HTMLDivElement;
  iconEl: SVGSVGElement;
  iconUse: SVGUseElement;
  textEl: HTMLSpanElement;
  active: boolean;
  worldPos: THREE.Vector3;
  age: number;
  duration: number;
  scale: number;
  isAlert: boolean;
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
  /** Optional badge icon override (defaults to a best fit for `text`). */
  icon?: IconName;
}

interface PadLabelPoolEntry {
  el: HTMLDivElement;
  badgeEl: HTMLSpanElement;
  badgeUse: SVGUseElement;
  ringFg: SVGCircleElement;
  nameEl: HTMLSpanElement;
  priceEl: HTMLSpanElement;
  priceIcon: SVGSVGElement;
  priceUse: SVGUseElement;
  priceTextEl: HTMLSpanElement;
  lastIcon: string;
  lastPriceIcon: string;
}

interface NameTagPoolEntry {
  el: HTMLDivElement;
  iconEl: SVGSVGElement;
  iconUse: SVGUseElement;
  textEl: HTMLSpanElement;
  subEl: HTMLSpanElement;
  lastIcon: string;
}

/** Eased per-label presentation state, keyed by label identity (kind + text). */
interface LabelMotion {
  offsetY: number;
  opacity: number;
  far: boolean;
  seen: number;
}

interface Candidate {
  item: WorldLabelItem;
  key: string;
  sx: number;
  sy: number;
  dist: number;
  scale: number;
  baseOpacity: number;
  w: number;
  h: number;
  priority: number;
  zone: IconName | null;
  far: boolean;
  targetOffset: number;
  hiddenByOverlap: boolean;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const POOL_SIZE = 24;
const PAD_LABEL_POOL = 8;
const NAMETAG_POOL = 10;
const PAD_RING_R = 15;
const PAD_RING_CIRC = 2 * Math.PI * PAD_RING_R;

/** Hard cull distance (m). */
const MAX_LABEL_DIST = 38;
/** Pads collapse to name-only beyond this distance (with 2 m hysteresis). */
const FAR_COMPACT_DIST = 22;
/** Name tags fade between these distances so crowds of bots don't clutter. */
const TAG_FADE_START = 16;
const TAG_FADE_END = 26;
/** Pads / signs fade between these. */
const PAD_FADE_START = 28;

/** V4 D5: max simultaneous non-alert world popups. */
const MAX_LIVE_POPUPS = 6;
const _spawnTmp = new THREE.Vector3();

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

function setUse(use: SVGUseElement, name: string): void {
  use.setAttribute('href', `#sd-icon-${name}`);
}

function priceArt(price: string): IconName | null {
  if (!price) return null;
  if (price.includes('$')) return 'art-cash';
  if (/coin/i.test(price)) return 'art-coin';
  if (/diamond/i.test(price)) return 'art-gem';
  if (/max/i.test(price)) return 'art-star';
  return null;
}

export class FloatingText {
  private pool: FloatingEntry[] = [];
  private padLabels: PadLabelPoolEntry[] = [];
  private nameTags: NameTagPoolEntry[] = [];
  private projected = new THREE.Vector3();
  private motion = new Map<string, LabelMotion>();
  private frame = 0;
  private candidates: Candidate[] = [];

  constructor(private root: HTMLElement, bus: EventBus) {
    for (let i = 0; i < POOL_SIZE; i++) {
      const el = document.createElement('div');
      el.className = 'floating-popup hidden';
      const iconEl = createIcon('art-cash', 'floating-popup-icon hidden');
      const iconUse = iconEl.querySelector('use') as SVGUseElement;
      const textEl = document.createElement('span');
      textEl.className = 'floating-popup-text';
      el.append(iconEl, textEl);
      this.root.appendChild(el);
      this.pool.push({
        el,
        iconEl,
        iconUse,
        textEl,
        active: false,
        worldPos: new THREE.Vector3(),
        age: 0,
        duration: 1.15,
        scale: 1,
        isAlert: false,
      });
    }

    for (let i = 0; i < PAD_LABEL_POOL; i++) {
      const el = document.createElement('div');
      el.className = 'world-pad-billboard hidden';

      const badgeEl = document.createElement('span');
      badgeEl.className = 'world-pad-badge';

      const ringSvg = document.createElementNS(SVG_NS, 'svg');
      ringSvg.setAttribute('class', 'world-pad-ring');
      ringSvg.setAttribute('viewBox', '0 0 36 36');
      ringSvg.setAttribute('aria-hidden', 'true');

      const bg = document.createElementNS(SVG_NS, 'circle');
      bg.setAttribute('class', 'world-pad-ring-bg');
      bg.setAttribute('cx', '18');
      bg.setAttribute('cy', '18');
      bg.setAttribute('r', String(PAD_RING_R));

      const ringFg = document.createElementNS(SVG_NS, 'circle');
      ringFg.setAttribute('class', 'world-pad-ring-fg');
      ringFg.setAttribute('cx', '18');
      ringFg.setAttribute('cy', '18');
      ringFg.setAttribute('r', String(PAD_RING_R));
      ringFg.style.strokeDasharray = `${PAD_RING_CIRC}`;
      ringFg.style.strokeDashoffset = `${PAD_RING_CIRC}`;
      ringSvg.append(bg, ringFg);

      const badgeIcon = createIcon('art-pedestal', 'world-pad-icon');
      const badgeUse = badgeIcon.querySelector('use') as SVGUseElement;
      badgeEl.append(ringSvg, badgeIcon);

      const textWrap = document.createElement('div');
      textWrap.className = 'world-pad-text';
      const nameEl = document.createElement('span');
      nameEl.className = 'world-pad-name';
      const priceEl = document.createElement('span');
      priceEl.className = 'world-pad-price';
      const priceIcon = createIcon('art-cash', 'world-pad-price-icon');
      const priceUse = priceIcon.querySelector('use') as SVGUseElement;
      const priceTextEl = document.createElement('span');
      priceEl.append(priceIcon, priceTextEl);
      textWrap.append(nameEl, priceEl);

      el.append(badgeEl, textWrap);
      this.root.appendChild(el);
      this.padLabels.push({
        el,
        badgeEl,
        badgeUse,
        ringFg,
        nameEl,
        priceEl,
        priceIcon,
        priceUse,
        priceTextEl,
        lastIcon: 'art-pedestal',
        lastPriceIcon: 'art-cash',
      });
    }

    for (let i = 0; i < NAMETAG_POOL; i++) {
      const el = document.createElement('div');
      el.className = 'world-nametag hidden';
      const iconEl = createIcon('art-crown', 'world-nametag-icon hidden');
      const iconUse = iconEl.querySelector('use') as SVGUseElement;
      const textWrap = document.createElement('span');
      textWrap.className = 'world-nametag-text';
      const textEl = document.createElement('span');
      textEl.className = 'world-nametag-name';
      const subEl = document.createElement('span');
      subEl.className = 'world-nametag-sub hidden';
      textWrap.append(textEl, subEl);
      el.append(iconEl, textWrap);
      this.root.appendChild(el);
      this.nameTags.push({ el, iconEl, iconUse, textEl, subEl, lastIcon: 'art-crown' });
    }

    bus.on('FLOATING_TEXT_REQUEST', ({ text, color, position, scale }) => {
      this.spawn(text, color, position.x, position.y, position.z, scale ?? 1);
    });
  }

  spawn(text: string, color: string, x: number, y: number, z: number, scale = 1): void {
    const art = popupArt(text);
    const isAlert = art === 'art-alert' || art === 'art-question';
    // V4 D5: collapse duplicates (same text, nearby, still young) and cap the
    // number of non-alert popups on screen so pickups never carpet the view.
    let live = 0;
    for (const item of this.pool) {
      if (!item.active) continue;
      if (item.textEl.textContent === text && item.age < 0.45 && item.worldPos.distanceToSquared(_spawnTmp.set(x, y, z)) < 9) {
        item.age = 0;
        return;
      }
      if (!item.isAlert) live++;
    }
    if (!isAlert && live >= MAX_LIVE_POPUPS) {
      // Recycle the oldest non-alert popup instead of adding another.
      let oldest: FloatingEntry | null = null;
      for (const item of this.pool) if (item.active && !item.isAlert && (!oldest || item.age > oldest.age)) oldest = item;
      if (oldest) {
        oldest.active = false;
        oldest.el.classList.add('hidden');
      }
    }
    const slot = this.pool.find((item) => !item.active) ?? this.pool[0]!;
    slot.active = true;
    slot.worldPos.set(x, y, z);
    slot.age = 0;
    slot.duration = isAlert ? 1.4 : 1.15;
    slot.scale = scale;
    slot.isAlert = isAlert;
    slot.textEl.textContent = text;
    slot.el.style.color = color;
    slot.el.className = `floating-popup${isAlert ? ' floating-popup--alert' : ''}`;
    if (art) setUse(slot.iconUse, art);
    slot.iconEl.classList.toggle('hidden', !art);
    slot.el.setAttribute('aria-label', text);
  }

  update(dt: number, camera: THREE.Camera, worldLabels: readonly WorldLabelItem[], player?: THREE.Vector3): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.frame++;

    this.updatePopups(dt, camera, width, height);

    // ---- 1. Project + classify every world label --------------------------------
    // Reserve the projected avatar from head to feet, independently of
    // the name tag. A pad directly underfoot must still show its price.
    let playerX = 0, head = 0, feet = 0;
    if (player) {
      this.projected.copy(player).project(camera);
      playerX = (0.5 + this.projected.x * 0.5) * width;
      feet = (0.5 - this.projected.y * 0.5) * height;
      this.projected.copy(player);
      this.projected.y += 2.25;
      this.projected.project(camera);
      head = (0.5 - this.projected.y * 0.5) * height - 10;
    }
    const cands = this.candidates;
    cands.length = 0;
    for (const item of worldLabels) {
      this.projected.set(item.position.x, item.position.y + (item.yOffset ?? 0), item.position.z);
      const dist = camera.position.distanceTo(this.projected);
      if (dist > MAX_LABEL_DIST) continue;

      this.projected.project(camera);
      if (this.projected.z > 1 || Math.abs(this.projected.x) > 1.1 || Math.abs(this.projected.y) > 1.1) {
        continue;
      }

      const zone = item.kind === 'nametag' ? zoneBadgeFor(item.text) : null;
      const isPadLike = item.kind === 'pad' || zone !== null;
      const key = `${item.kind}:${item.text}`;
      let m = this.motion.get(key);
      if (!m) {
        m = { offsetY: 0, opacity: 0, far: dist > FAR_COMPACT_DIST, seen: this.frame };
        this.motion.set(key, m);
      }
      m.seen = this.frame;
      // Hysteresis keeps the compact/full switch from flickering at the threshold.
      if (m.far && dist < FAR_COMPACT_DIST - 2) m.far = false;
      else if (!m.far && dist > FAR_COMPACT_DIST) m.far = true;

      const scale = clamp(1.22 - dist * 0.017, 0.62, 1.08);
      const baseOpacity = isPadLike
        ? 1 - clamp((dist - PAD_FADE_START) / (MAX_LABEL_DIST - PAD_FADE_START), 0, 1)
        : item.isVip
          ? 1 - clamp((dist - TAG_FADE_END) / 8, 0, 1)
          : 1 - clamp((dist - TAG_FADE_START) / (TAG_FADE_END - TAG_FADE_START), 0, 1);
      if (baseOpacity <= 0.01 && m.opacity <= 0.01) continue;

      const far = item.kind === 'pad' && m.far;
      const chars =
        item.kind === 'pad'
          ? Math.max(item.text.length, far ? 0 : (item.priceText ?? '').length + 2)
          : item.text.length;
      const w = (item.kind === 'pad' ? 58 + chars * 7.4 : zone ? 50 + chars * 6.6 : 22 + chars * 8) * scale;
      const h = (item.kind === 'pad' ? (far ? 38 : 46) : zone ? 40 : 26) * scale;

      cands.push({
        item,
        key,
        sx: (this.projected.x * 0.5 + 0.5) * width,
        sy: (-this.projected.y * 0.5 + 0.5) * height,
        dist,
        scale,
        baseOpacity,
        w,
        h,
        priority: isPadLike ? 0 : item.isVip ? 1 : 2,
        zone,
        far,
        targetOffset: 0,
        hiddenByOverlap: false,
      });
    }

    // ---- 2. Declutter: nearest / most important first, stack the rest upward ----
    cands.sort((a, b) => a.priority - b.priority || a.dist - b.dist);
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i]!;
      const overlapsPlayer = player && c.sy > head && c.sy - c.h < feet &&
        Math.abs(c.sx - playerX) < c.w / 2 + Math.max(25, (feet - head) * 0.26);
      let offset = overlapsPlayer ? c.sy - head : 0;
      if (overlapsPlayer) {
        const motion = this.motion.get(c.key)!;
        motion.offsetY = Math.max(offset, motion.offsetY);
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        let hit: Candidate | null = null;
        const top = c.sy - c.h - offset;
        for (let j = 0; j < i; j++) {
          const o = cands[j]!;
          if (o.hiddenByOverlap) continue;
          const oTop = o.sy - o.h - o.targetOffset;
          if (
            Math.abs(c.sx - o.sx) < (c.w + o.w) * 0.5 + 4 &&
            top < oTop + o.h + 3 &&
            oTop < top + c.h + 3
          ) {
            hit = o;
            break;
          }
        }
        if (!hit) break;
        offset = c.sy - (hit.sy - hit.h - hit.targetOffset) + 4;
        if (attempt === 2 || offset > 90) {
          // Too crowded: plain name tags fade out, pads/signs keep the stacked slot.
          if (c.priority === 2) c.hiddenByOverlap = true;
          break;
        }
      }
      c.targetOffset = Math.max(0, offset);
    }

    // ---- 3. Ease + render into pooled DOM -----------------------------------------
    const ease = clamp(dt * 10, 0, 1);
    const fade = clamp(dt * 7, 0, 1);
    let padIdx = 0;
    let tagIdx = 0;

    for (const c of cands) {
      const m = this.motion.get(c.key)!;
      m.offsetY += (c.targetOffset - m.offsetY) * ease;
      const targetOpacity = c.hiddenByOverlap ? 0 : c.baseOpacity;
      m.opacity += (targetOpacity - m.opacity) * fade;
      if (m.opacity < 0.02 && targetOpacity === 0) continue;

      const transform =
        `translate3d(${c.sx.toFixed(1)}px, ${(c.sy - m.offsetY).toFixed(1)}px, 0) ` +
        `translate(-50%, -100%) scale(${c.scale.toFixed(3)})`;
      const item = c.item;

      if (item.kind === 'pad') {
        const slot = this.padLabels[padIdx++];
        if (!slot) continue;
        this.renderPad(slot, item, c.far);
        slot.el.style.opacity = m.opacity.toFixed(2);
        slot.el.style.transform = transform;
        slot.el.style.zIndex = String(1000 - Math.round(c.dist * 10));
      } else {
        const slot = this.nameTags[tagIdx++];
        if (!slot) continue;
        this.renderTag(slot, item, c.zone);
        slot.el.style.opacity = m.opacity.toFixed(2);
        slot.el.style.transform = transform;
        slot.el.style.zIndex = String(900 - Math.round(c.dist * 10));
      }
    }

    for (let i = padIdx; i < this.padLabels.length; i++) {
      this.padLabels[i]!.el.classList.add('hidden');
    }
    for (let i = tagIdx; i < this.nameTags.length; i++) {
      this.nameTags[i]!.el.classList.add('hidden');
    }

    // Forget labels that have been off-screen for a while (~2 s at 60 fps).
    if (this.frame % 120 === 0) {
      for (const [key, m] of this.motion) {
        if (this.frame - m.seen > 120) this.motion.delete(key);
      }
    }
  }

  private updatePopups(dt: number, camera: THREE.Camera, width: number, height: number): void {
    for (const item of this.pool) {
      if (!item.active) continue;
      item.age += dt;
      if (item.age >= item.duration) {
        item.active = false;
        item.el.classList.add('hidden');
        continue;
      }

      const progress = item.age / item.duration;
      // Ease-out rise; alerts hover in place above the guard's head.
      const rise = item.isAlert ? 0.25 * (1 - (1 - progress) ** 3) : 1.4 * (1 - (1 - progress) ** 2);
      this.projected.set(item.worldPos.x, item.worldPos.y + rise, item.worldPos.z);
      const dist = camera.position.distanceTo(this.projected);
      this.projected.project(camera);

      if (this.projected.z > 1) {
        item.el.classList.add('hidden');
        continue;
      }

      const sx = (this.projected.x * 0.5 + 0.5) * width;
      const sy = (-this.projected.y * 0.5 + 0.5) * height;
      const opacity = progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3;
      // One-shot pop (no repeat) so it never strobes.
      const pop = progress < 0.12 ? 0.6 + (progress / 0.12) * 0.55 : progress < 0.22 ? 1.15 - ((progress - 0.12) / 0.1) * 0.15 : 1;
      const distScale = clamp(14 / Math.max(1, dist), 0.6, 1.25);

      item.el.classList.remove('hidden');
      item.el.style.opacity = opacity.toFixed(2);
      item.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${(item.scale * pop * distScale).toFixed(3)})`;
    }
  }

  private renderPad(slot: PadLabelPoolEntry, item: WorldLabelItem, far: boolean): void {
    if (slot.nameEl.textContent !== item.text) slot.nameEl.textContent = item.text;
    const price = item.priceText ?? '';
    if (slot.priceTextEl.textContent !== price) slot.priceTextEl.textContent = price;

    const icon = item.icon ?? worldLabelArt(item.text);
    if (icon !== slot.lastIcon) {
      slot.lastIcon = icon;
      setUse(slot.badgeUse, icon);
    }
    const pIcon = priceArt(price);
    slot.priceIcon.classList.toggle('hidden', !pIcon);
    if (pIcon && pIcon !== slot.lastPriceIcon) {
      slot.lastPriceIcon = pIcon;
      setUse(slot.priceUse, pIcon);
    }

    const prog = clamp(item.progress ?? 0, 0, 1);
    slot.ringFg.style.strokeDashoffset = `${(PAD_RING_CIRC * (1 - prog)).toFixed(2)}`;
    // Cyan "affordable" treatment only for real purchases (cash / coin prices).
    const affordable = Boolean(item.affordable) && (pIcon === 'art-cash' || pIcon === 'art-coin');
    slot.el.classList.toggle('is-affordable', affordable);
    slot.el.classList.toggle('is-far', far);
    slot.el.classList.toggle('is-maxed', pIcon === 'art-star');
    slot.priceEl.classList.toggle('hidden', price.length === 0);
    slot.badgeEl.style.setProperty('--label-accent', item.color);
    slot.el.classList.remove('hidden');
  }

  private renderTag(slot: NameTagPoolEntry, item: WorldLabelItem, zone: IconName | null): void {
    let name = item.text;
    let sub = '';
    if (zone) {
      // "Zone 2 · Laser Hall (Tier 2 · Common–Rare)" -> title + tier sub-line.
      const cut = name.lastIndexOf(' (');
      if (cut > 0 && name.endsWith(')')) {
        sub = name.slice(cut + 2, -1);
        name = name.slice(0, cut);
      }
    }
    if (slot.textEl.textContent !== name) slot.textEl.textContent = name;
    if (slot.subEl.textContent !== sub) slot.subEl.textContent = sub;
    slot.subEl.classList.toggle('hidden', sub.length === 0);

    const icon: IconName | null = zone ?? (item.isVip ? 'art-crown' : null);
    slot.iconEl.classList.toggle('hidden', !icon);
    if (icon && icon !== slot.lastIcon) {
      slot.lastIcon = icon;
      setUse(slot.iconUse, icon);
    }
    slot.el.classList.toggle('world-nametag--zone', zone !== null);
    slot.el.classList.toggle('world-nametag--vip', Boolean(item.isVip) && zone === null);
    slot.el.classList.toggle('world-nametag--self', item.text === 'You');
    if (zone) slot.el.style.setProperty('--label-accent', item.color);
    slot.el.classList.remove('hidden');
  }
}
