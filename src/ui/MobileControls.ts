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
  private dashBtn: HTMLButtonElement;
  private dashLabel: HTMLSpanElement;
  private dashRingProg: SVGCircleElement;
  private locateBtn: HTMLButtonElement;
  private locateLabel: HTMLSpanElement;
  private locateRingProg: SVGCircleElement;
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

    const interact = this.makeRingButton({
      btnClass: 'mobile-btn mobile-btn-interact hidden',
      icon: 'art-hand',
      label: 'USE',
      ringClass: 'mobile-interact-ring',
      progClass: 'mobile-interact-ring-prog',
      initialOffset: RING_CIRCUMFERENCE,
    });
    this.interactBtn = interact.btn;
    this.interactLabel = interact.label;
    this.interactRingProg = interact.prog;

    const locate = this.makeRingButton({
      btnClass: 'mobile-btn mobile-btn-locate',
      icon: 'art-locate',
      label: 'LOCATE',
      ringClass: 'mobile-locate-ring',
      progClass: 'mobile-locate-ring-prog',
      initialOffset: 0,
    });
    this.locateBtn = locate.btn;
    this.locateLabel = locate.label;
    this.locateRingProg = locate.prog;

    const dash = this.makeRingButton({
      btnClass: 'mobile-btn mobile-btn-gadget mobile-btn-dash hidden',
      icon: 'art-dash',
      label: 'DASH',
      ringClass: 'mobile-gadget-ring',
      progClass: 'mobile-gadget-ring-prog',
      initialOffset: 0,
    });
    this.dashBtn = dash.btn;
    this.dashLabel = dash.label;
    this.dashRingProg = dash.prog;

    const gadget = this.makeRingButton({
      btnClass: 'mobile-btn mobile-btn-gadget hidden',
      icon: 'art-grapple',
      label: 'GADGET',
      ringClass: 'mobile-gadget-ring',
      progClass: 'mobile-gadget-ring-prog',
      initialOffset: 0,
    });
    this.gadgetBtn = gadget.btn;
    this.gadgetLabel = gadget.label;
    this.gadgetRingProg = gadget.prog;

    this.jumpBtn = document.createElement('button');
    this.jumpBtn.type = 'button';
    this.jumpBtn.className = 'mobile-btn mobile-btn-jump';
    const jumpLabel = document.createElement('span');
    jumpLabel.className = 'mobile-btn-label';
    jumpLabel.textContent = 'JUMP';
    this.jumpBtn.append(createIcon('art-jump', 'mobile-btn-icon'), jumpLabel);

    actions.append(this.interactBtn, this.locateBtn, this.gadgetBtn, this.dashBtn, this.jumpBtn);
    this.container.append(leftZone, lookZone, actions);
    root.appendChild(this.container);

    this.bindStick(leftZone);
    this.bindLook(lookZone);
    this.bindButtons();
  }

  reset(): void {
    this.activeStickPointer = this.activeLookPointer = null;
    this.pinchPointers.clear();
    this.prevPinchDist = null;
    this.stickBase.classList.remove('active');
    this.stickKnob.style.transform = 'translate(-50%, -50%)';
    this.input.setVirtualStick(0, 0);
    this.input.setVirtualJump(false);
    this.input.setVirtualInteract(false);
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
    // No gadget equipped: hide the button instead of showing a dead "NONE" control.
    this.gadgetBtn.classList.toggle('hidden', !enabled);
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

  /** V4 D4: mobile DASH button — visible once the player owns Dash capacity. */
  setDashState(ready: number, capacity: number, chargeFrac: number): void {
    this.dashBtn.classList.toggle('hidden', capacity <= 0);
    if (capacity <= 0) return;
    this.dashLabel.textContent = `DASH ${ready}`;
    this.dashBtn.disabled = ready < 1;
    const p = ready >= capacity ? 1 : Math.max(0, Math.min(1, chargeFrac));
    this.dashRingProg.style.strokeDashoffset = `${RING_CIRCUMFERENCE * (1 - p)}`;
  }

  /** V4 AG-9: mobile Locate button + 4 s cooldown ring synced to GuideDirector. */
  setLocateState(cooldownRemaining: number, duration = 4): void {
    const active = cooldownRemaining > 0.05;
    this.locateLabel.textContent = active ? `${Math.ceil(cooldownRemaining)}s` : 'LOCATE';
    this.locateBtn.disabled = active;
    const denom = Math.max(0.1, duration);
    const readyPct = !active ? 1 : Math.max(0, 1 - cooldownRemaining / denom);
    this.locateRingProg.style.strokeDashoffset = `${RING_CIRCUMFERENCE * (1 - readyPct)}`;
  }

  private makeRingButton(cfg: {
    btnClass: string;
    icon: Parameters<typeof createIcon>[0];
    label: string;
    ringClass: string;
    progClass: string;
    initialOffset: number;
  }): { btn: HTMLButtonElement; label: HTMLSpanElement; prog: SVGCircleElement } {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = cfg.btnClass;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', cfg.ringClass);
    svg.setAttribute('viewBox', '0 0 68 68');
    svg.setAttribute('aria-hidden', 'true');

    const track = document.createElementNS(SVG_NS, 'circle');
    track.setAttribute('class', 'mobile-gadget-ring-track');
    track.setAttribute('cx', '34');
    track.setAttribute('cy', '34');
    track.setAttribute('r', String(RING_RADIUS));

    const prog = document.createElementNS(SVG_NS, 'circle');
    prog.setAttribute('class', cfg.progClass);
    prog.setAttribute('cx', '34');
    prog.setAttribute('cy', '34');
    prog.setAttribute('r', String(RING_RADIUS));
    prog.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
    prog.style.strokeDashoffset = `${cfg.initialOffset}`;
    svg.append(track, prog);

    const lbl = document.createElement('span');
    lbl.className = 'mobile-btn-label';
    lbl.textContent = cfg.label;
    btn.append(svg, createIcon(cfg.icon, 'mobile-btn-icon'), lbl);
    return { btn, label: lbl, prog };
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
    zone.addEventListener('lostpointercapture', resetStick);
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
      // Keep the remaining finger anchored after a pinch, even if the
      // original look finger was lifted first. Avoid a jump on the next drag.
      const remaining = this.pinchPointers.entries().next().value;
      this.activeLookPointer = remaining?.[0] ?? null;
      if (remaining) {
        this.lastLookX = remaining[1].x;
        this.lastLookY = remaining[1].y;
      }
    };

    zone.addEventListener('pointerup', resetLook);
    zone.addEventListener('pointercancel', resetLook);
    zone.addEventListener('lostpointercapture', resetLook);
  }

  private bindButtons(): void {
    this.jumpBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.jumpBtn.setPointerCapture?.(e.pointerId);
      this.input.setVirtualJump(true);
    });
    const endJump = () => this.input.setVirtualJump(false);
    this.jumpBtn.addEventListener('pointerup', endJump);
    this.jumpBtn.addEventListener('pointercancel', endJump);
    this.jumpBtn.addEventListener('lostpointercapture', endJump);

    this.gadgetBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.input.triggerGadget();
    });
    this.dashBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.input.triggerDash();
    });
    this.locateBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.input.triggerLocator();
    });
    // Hold-to-steal: the button reports held state, not just a tap.
    this.interactBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.interactBtn.setPointerCapture?.(e.pointerId);
      this.input.setVirtualInteract(true);
    });
    const endInteract = () => this.input.setVirtualInteract(false);
    this.interactBtn.addEventListener('pointerup', endInteract);
    this.interactBtn.addEventListener('pointercancel', endInteract);
    this.interactBtn.addEventListener('lostpointercapture', endInteract);
    this.interactBtn.addEventListener('pointerleave', endInteract);
  }
}
