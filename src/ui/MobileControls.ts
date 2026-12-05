import type { InputManager } from '../core/InputManager';
import { createIcon } from './icons';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RING_RADIUS = 30;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export class MobileControls {
  private container: HTMLElement;
  private stickBase: HTMLDivElement;
  private stickKnob: HTMLDivElement;
  private jumpBtn: HTMLButtonElement;
  private gadgetBtn: HTMLButtonElement;
  private gadgetLabel: HTMLSpanElement;
  private gadgetRingProg: SVGCircleElement;
  private interactBtn: HTMLButtonElement;
  private interactLabel: HTMLSpanElement;
  private interactRingProg: SVGCircleElement;

  private activeStickPointer: number | null = null;
  private stickOriginX = 0;
  private stickOriginY = 0;
  private activeLookPointer: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;
  private pinchPointers = new Map<number, { x: number; y: number }>();
  private prevPinchDist: number | null = null;
  private visible = false;

  constructor(root: HTMLElement, private input: InputManager) {
    this.container = document.createElement('div');
    this.container.className = 'mobile-controls hidden';

    // Left stick zone + floating base/knob
    const leftZone = document.createElement('div');
    leftZone.className = 'mobile-stick-zone';

    this.stickBase = document.createElement('div');
    this.stickBase.className = 'mobile-stick-base';
    this.stickKnob = document.createElement('div');
    this.stickKnob.className = 'mobile-stick-knob';
    this.stickBase.appendChild(this.stickKnob);
    leftZone.appendChild(this.stickBase);

    // Right look zone
    const lookZone = document.createElement('div');
    lookZone.className = 'mobile-look-zone';

    // Action buttons
    const actions = document.createElement('div');
    actions.className = 'mobile-action-cluster';

    this.interactBtn = document.createElement('button');
    this.interactBtn.type = 'button';
    this.interactBtn.className = 'mobile-btn mobile-btn-interact hidden';

    const interactRingSvg = document.createElementNS(SVG_NS, 'svg');
    interactRingSvg.setAttribute('class', 'mobile-interact-ring');
    interactRingSvg.setAttribute('viewBox', '0 0 68 68');
    interactRingSvg.setAttribute('aria-hidden', 'true');

    const interactTrack = document.createElementNS(SVG_NS, 'circle');
    interactTrack.setAttribute('class', 'mobile-gadget-ring-track');
    interactTrack.setAttribute('cx', '34');
    interactTrack.setAttribute('cy', '34');
    interactTrack.setAttribute('r', String(RING_RADIUS));

    this.interactRingProg = document.createElementNS(SVG_NS, 'circle');
    this.interactRingProg.setAttribute('class', 'mobile-interact-ring-prog');
    this.interactRingProg.setAttribute('cx', '34');
    this.interactRingProg.setAttribute('cy', '34');
    this.interactRingProg.setAttribute('r', String(RING_RADIUS));
    this.interactRingProg.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
    this.interactRingProg.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;
    interactRingSvg.append(interactTrack, this.interactRingProg);

    this.interactLabel = document.createElement('span');
    this.interactLabel.className = 'mobile-btn-label';
    this.interactLabel.textContent = 'USE';
    this.interactBtn.append(interactRingSvg, createIcon('art-hand', 'mobile-btn-icon'), this.interactLabel);

    this.gadgetBtn = document.createElement('button');
    this.gadgetBtn.type = 'button';
    this.gadgetBtn.className = 'mobile-btn mobile-btn-gadget';

    const ringSvg = document.createElementNS(SVG_NS, 'svg');
    ringSvg.setAttribute('class', 'mobile-gadget-ring');
    ringSvg.setAttribute('viewBox', '0 0 68 68');
    ringSvg.setAttribute('aria-hidden', 'true');

    const track = document.createElementNS(SVG_NS, 'circle');
    track.setAttribute('class', 'mobile-gadget-ring-track');
    track.setAttribute('cx', '34');
    track.setAttribute('cy', '34');
    track.setAttribute('r', String(RING_RADIUS));

    this.gadgetRingProg = document.createElementNS(SVG_NS, 'circle');
    this.gadgetRingProg.setAttribute('class', 'mobile-gadget-ring-prog');
    this.gadgetRingProg.setAttribute('cx', '34');
    this.gadgetRingProg.setAttribute('cy', '34');
    this.gadgetRingProg.setAttribute('r', String(RING_RADIUS));
    this.gadgetRingProg.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
    this.gadgetRingProg.style.strokeDashoffset = '0';

    ringSvg.append(track, this.gadgetRingProg);

    this.gadgetLabel = document.createElement('span');
    this.gadgetLabel.className = 'mobile-btn-label';
    this.gadgetLabel.textContent = 'GADGET';
    this.gadgetBtn.append(ringSvg, createIcon('art-dash', 'mobile-btn-icon'), this.gadgetLabel);

    this.jumpBtn = document.createElement('button');
    this.jumpBtn.type = 'button';
    this.jumpBtn.className = 'mobile-btn mobile-btn-jump';
    const jumpLabel = document.createElement('span');
    jumpLabel.className = 'mobile-btn-label';
    jumpLabel.textContent = 'JUMP';
    this.jumpBtn.append(createIcon('art-jump', 'mobile-btn-icon'), jumpLabel);

    actions.append(this.interactBtn, this.gadgetBtn, this.jumpBtn);
    this.container.append(leftZone, lookZone, actions);
    root.appendChild(this.container);

    this.bindStick(leftZone);
    this.bindLook(lookZone);
    this.bindButtons();
  }

  show(): void {
    if (this.visible) return;
    this.visible = true;
    this.container.classList.remove('hidden');
  }

  setInteractVisible(show: boolean, label = 'USE', progress = 0): void {
    this.interactLabel.textContent = label;
    this.interactBtn.classList.toggle('hidden', !show);
    const p = Math.max(0, Math.min(1, progress));
    this.interactRingProg.style.strokeDashoffset = `${RING_CIRCUMFERENCE * (1 - p)}`;
  }

  setGadgetState(
    label: string,
    enabled: boolean,
    cooldownRemaining: number,
    cooldownDuration = 1
  ): void {
    this.gadgetLabel.textContent = cooldownRemaining > 0 ? `${Math.ceil(cooldownRemaining)}s` : label;
    this.gadgetBtn.disabled = !enabled || cooldownRemaining > 0;

    if (!enabled) {
      this.gadgetRingProg.style.strokeDashoffset = `${RING_CIRCUMFERENCE}`;
      return;
    }
    const denom = Math.max(0.1, cooldownDuration);
    const readyPct = cooldownRemaining <= 0 ? 1 : Math.max(0, 1 - cooldownRemaining / denom);
    this.gadgetRingProg.style.strokeDashoffset = `${RING_CIRCUMFERENCE * (1 - readyPct)}`;
  }

  private bindStick(zone: HTMLElement): void {
    const maxRadius = 46;
    zone.addEventListener('pointerdown', (e) => {
      if (this.activeStickPointer !== null) return;
      this.input.markTouchActive();
      this.activeStickPointer = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      this.stickOriginX = e.clientX;
      this.stickOriginY = e.clientY;
      this.stickBase.style.left = `${e.clientX}px`;
      this.stickBase.style.top = `${e.clientY}px`;
      this.stickBase.classList.add('active');
      this.stickKnob.style.transform = 'translate(-50%, -50%)';
    });

    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.activeStickPointer) return;
      const dx = e.clientX - this.stickOriginX;
      const dy = e.clientY - this.stickOriginY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxRadius);
      const angle = Math.atan2(dy, dx);
      const ox = Math.cos(angle) * clamped;
      const oy = Math.sin(angle) * clamped;
      this.stickKnob.style.transform = `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`;
      this.input.setVirtualStick(ox / maxRadius, oy / maxRadius);
    });

    const resetStick = (e: PointerEvent) => {
      if (e.pointerId !== this.activeStickPointer) return;
      this.activeStickPointer = null;
      this.stickBase.classList.remove('active');
      this.stickKnob.style.transform = 'translate(-50%, -50%)';
      this.input.setVirtualStick(0, 0);
    };

    zone.addEventListener('pointerup', resetStick);
    zone.addEventListener('pointercancel', resetStick);
  }

  private bindLook(zone: HTMLElement): void {
    zone.addEventListener('pointerdown', (e) => {
      this.input.markTouchActive();
      this.pinchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pinchPointers.size === 2) {
        const pts = Array.from(this.pinchPointers.values());
        this.prevPinchDist = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
      }
      if (this.activeLookPointer === null) {
        this.activeLookPointer = e.pointerId;
        zone.setPointerCapture?.(e.pointerId);
        this.lastLookX = e.clientX;
        this.lastLookY = e.clientY;
      }
    });

    zone.addEventListener('pointermove', (e) => {
      if (this.pinchPointers.has(e.pointerId)) {
        this.pinchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (this.pinchPointers.size >= 2 && this.prevPinchDist !== null) {
        const pts = Array.from(this.pinchPointers.values());
        const dist = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
        const delta = (this.prevPinchDist - dist) * 0.035;
        this.prevPinchDist = dist;
        if (Math.abs(delta) > 0.001) {
          this.input.addTouchZoomDelta(delta);
        }
        return;
      }
      if (e.pointerId !== this.activeLookPointer) return;
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.input.addTouchLookDelta(dx, dy);
    });

    const resetLook = (e: PointerEvent) => {
      this.pinchPointers.delete(e.pointerId);
      if (this.pinchPointers.size < 2) {
        this.prevPinchDist = null;
      }
      if (e.pointerId === this.activeLookPointer) {
        this.activeLookPointer = null;
      }
    };

    zone.addEventListener('pointerup', resetLook);
    zone.addEventListener('pointercancel', resetLook);
  }

  private bindButtons(): void {
    this.jumpBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.input.setVirtualJump(true);
    });
    const endJump = () => this.input.setVirtualJump(false);
    this.jumpBtn.addEventListener('pointerup', endJump);
    this.jumpBtn.addEventListener('pointercancel', endJump);

    this.gadgetBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.input.triggerGadget();
    });
    // Hold-to-steal: the button reports held state, not just a tap.
    this.interactBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.input.setVirtualInteract(true);
    });
    const endInteract = () => this.input.setVirtualInteract(false);
    this.interactBtn.addEventListener('pointerup', endInteract);
    this.interactBtn.addEventListener('pointercancel', endInteract);
    this.interactBtn.addEventListener('pointerleave', endInteract);
  }
}
