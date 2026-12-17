export interface InputSnapshot {
  moveX: number;
  moveZ: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  gadgetPressed: boolean;
  interactPressed: boolean;
  emotePressed: boolean;
  /** V4 D4: Dash (Q). */
  dashPressed?: boolean;
  /** V4 D6: hold R to show the guide locator line. */
  locatorHeld?: boolean;
  /** Interact currently held (F / mobile USE / gamepad B) — drives hold-to-steal. */
  interactHeld?: boolean;
  cameraYawDelta: number;
  cameraPitchDelta: number;
  cameraZoomDelta: number;
}

export class InputManager {
  private keys = new Set<string>();
  private virtualStickX = 0;
  private virtualStickZ = 0;
  private virtualJumpHeld = false;
  private virtualInteractHeld = false;

  private pendingJumpPress = false;
  private pendingGadgetPress = false;
  private pendingInteractPress = false;
  private pendingEmotePress = false;
  private pendingDashPress = false;
  private pendingLocatorPress = false;
  private pendingYawDelta = 0;
  private pendingPitchDelta = 0;
  private pendingZoomDelta = 0;

  private isMouseDragging = false;
  /** True once the drag has moved past the dead zone (a plain click never turns the camera). */
  private dragRotating = false;
  private dragButton = -1;
  private dragPointerId = -1;
  private dragStartX = 0;
  private dragStartY = 0;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private isTouchDevice = false;
  private targetEl: HTMLElement | null = null;
  private onTouchDetectedCallback: (() => void) | null = null;
  private sensitivity = 1.0;
  private invertX = false;
  private invertY = false;

  private boundKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
  private boundKeyUp = (e: KeyboardEvent) => this.handleKeyUp(e);
  private boundMouseDown = (e: PointerEvent) => this.handleMouseDown(e);
  private boundMouseMove = (e: PointerEvent) => this.handleMouseMove(e);
  private boundMouseUp = (e: PointerEvent) => this.handleMouseUp(e);
  private boundVisibility = () => {
    if (document.hidden) this.boundBlur();
  };
  private boundWheel = (e: WheelEvent) => this.handleWheel(e);
  private boundContextMenu = (e: MouseEvent) => e.preventDefault();
  private boundBlur = () => {
    this.keys.clear();
    this.endDrag();
    this.pendingYawDelta = 0;
    this.pendingPitchDelta = 0;
    this.virtualStickX = 0;
    this.virtualStickZ = 0;
    this.virtualJumpHeld = false;
    this.virtualInteractHeld = false;
    this.pendingJumpPress = this.pendingInteractPress = this.pendingGadgetPress = false;
    this.pendingLocatorPress = this.pendingDashPress = this.pendingEmotePress = false;
    this.pendingZoomDelta = 0;
  };

  clearInput(): void {
    this.boundBlur();
  }

  attach(
    canvas: HTMLElement,
    onTouchDetected?: () => void,
    deviceType?: 'desktop' | 'mobile' | 'tablet' | null
  ): void {
    this.targetEl = canvas;
    this.onTouchDetectedCallback = onTouchDetected ?? null;

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    // Pointer events + pointer capture: the release is always delivered, even if the
    // button goes up outside the canvas/iframe, so the camera can't get "stuck" to the mouse.
    canvas.addEventListener('pointerdown', this.boundMouseDown);
    window.addEventListener('pointermove', this.boundMouseMove);
    window.addEventListener('pointerup', this.boundMouseUp);
    window.addEventListener('pointercancel', this.boundMouseUp);
    canvas.addEventListener('lostpointercapture', this.boundMouseUp);
    document.addEventListener('visibilitychange', this.boundVisibility);
    canvas.addEventListener('wheel', this.boundWheel, { passive: true });
    canvas.addEventListener('contextmenu', this.boundContextMenu);

    if (deviceType === 'mobile' || deviceType === 'tablet') {
      // Trust the SDK: a tablet/phone gets touch controls.
      this.markTouchActive();
    } else if (
      deviceType !== 'desktop' &&
      typeof window !== 'undefined' &&
      // SDK unavailable (local dev): fall back to the touch heuristic. Never
      // used when the SDK says desktop, since touchscreen laptops exist.
      (window.matchMedia?.('(pointer: coarse) and (hover: none)').matches ??
        (navigator.maxTouchPoints>0 && window.innerWidth<=1024))
    ) {
      this.markTouchActive();
    }
  }

  detach(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    if (this.targetEl) {
      this.targetEl.removeEventListener('pointerdown', this.boundMouseDown);
      this.targetEl.removeEventListener('lostpointercapture', this.boundMouseUp);
      this.targetEl.removeEventListener('wheel', this.boundWheel);
      this.targetEl.removeEventListener('contextmenu', this.boundContextMenu);
    }
    window.removeEventListener('pointermove', this.boundMouseMove);
    window.removeEventListener('pointerup', this.boundMouseUp);
    window.removeEventListener('pointercancel', this.boundMouseUp);
    document.removeEventListener('visibilitychange', this.boundVisibility);
  }

  markTouchActive(): void {
    if (!this.isTouchDevice) {
      this.isTouchDevice = true;
      this.onTouchDetectedCallback?.();
    }
  }

  setVirtualStick(x: number, z: number): void {
    this.virtualStickX = Math.max(-1, Math.min(1, x));
    this.virtualStickZ = Math.max(-1, Math.min(1, z));
  }

  setVirtualJump(held: boolean): void {
    if (held && !this.virtualJumpHeld) {
      this.pendingJumpPress = true;
    }
    this.virtualJumpHeld = held;
  }

  triggerGadget(): void {
    this.pendingGadgetPress = true;
  }

  triggerInteract(): void {
    this.pendingInteractPress = true;
  }

  /** Hold-style interact for touch/gamepad buttons (press edge also counts as a press). */
  setVirtualInteract(held: boolean): void {
    if (held && !this.virtualInteractHeld) this.pendingInteractPress = true;
    this.virtualInteractHeld = held;
  }

  triggerEmote(): void {
    this.pendingEmotePress = true;
  }

  /** V4 AG-9: pulse the Guide v3 locator from touch/UI controls. */
  /** Mobile DASH button (same as pressing Q). */
  triggerDash(): void {
    this.pendingDashPress = true;
  }

  triggerLocator(): void {
    this.pendingLocatorPress = true;
  }

  setCameraSensitivity(value: number): void {
    this.sensitivity = Number.isFinite(value) ? Math.max(0.5, Math.min(2.0, value)) : 1.0;
  }

  getCameraSensitivity(): number {
    return this.sensitivity;
  }

  setInvertAxes(invertX: boolean, invertY: boolean): void {
    this.invertX = Boolean(invertX);
    this.invertY = Boolean(invertY);
  }

  addTouchLookDelta(dx: number, dy: number): void {
    const sx = (this.invertX ? -1 : 1) * this.sensitivity;
    const sy = (this.invertY ? -1 : 1) * this.sensitivity;
    this.pendingYawDelta -= dx * 0.0055 * sx;
    this.pendingPitchDelta -= dy * 0.0045 * sy;
  }

  addTouchZoomDelta(delta: number): void {
    this.pendingZoomDelta += delta;
  }

  isTouchMode(): boolean {
    return this.isTouchDevice;
  }

  poll(): InputSnapshot {
    let kx = 0;
    let kz = 0;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) kz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) kz += 1;

    let moveX = kx + this.virtualStickX;
    let moveZ = kz + this.virtualStickZ;
    const lenSq = moveX * moveX + moveZ * moveZ;
    if (lenSq > 1) {
      const len = Math.sqrt(lenSq);
      moveX /= len;
      moveZ /= len;
    }

    const snap: InputSnapshot = {
      moveX,
      moveZ,
      jumpPressed: this.pendingJumpPress,
      jumpHeld: this.keys.has('Space') || this.virtualJumpHeld,
      gadgetPressed: this.pendingGadgetPress,
      interactPressed: this.pendingInteractPress,
      emotePressed: this.pendingEmotePress,
      dashPressed: this.pendingDashPress,
      locatorHeld: this.keys.has('KeyR') || this.pendingLocatorPress,
      interactHeld: this.keys.has('KeyF') || this.virtualInteractHeld,
      cameraYawDelta: this.pendingYawDelta,
      cameraPitchDelta: this.pendingPitchDelta,
      cameraZoomDelta: this.pendingZoomDelta,
    };

    this.pendingJumpPress = false;
    this.pendingGadgetPress = false;
    this.pendingInteractPress = false;
    this.pendingEmotePress = false;
    this.pendingDashPress = false;
    this.pendingLocatorPress = false;
    this.pendingYawDelta = 0;
    this.pendingPitchDelta = 0;
    this.pendingZoomDelta = 0;

    return snap;
  }

  private keyCode(e: KeyboardEvent): string {
    if (e.code) return e.code;
    if (/^[a-z]$/i.test(e.key)) return 'Key' + e.key.toUpperCase();
    return e.key === ' ' ? 'Space' : e.key === 'Shift' ? 'ShiftLeft' : e.key;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    const code = this.keyCode(e);
    // CrazyGames runs the game in an iframe: Space / arrows must not scroll the host page.
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault();
    if (code === 'Space' && !e.repeat) {
      this.pendingJumpPress = true;
    }
    if ((code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyE') && !e.repeat) {
      this.pendingGadgetPress = true;
    }
    if (code === 'KeyF' && !e.repeat) {
      this.pendingInteractPress = true;
    }
    if (code === 'KeyG' && !e.repeat) {
      this.pendingEmotePress = true;
    }
    if (code === 'KeyQ' && !e.repeat) {
      this.pendingDashPress = true;
    }
    this.keys.add(code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const code = this.keyCode(e);
    this.keys.delete(code);
  }

  private handleMouseDown(e: PointerEvent): void {
    // Touch/pen look is handled by MobileControls' look zone.
    if (e.pointerType && e.pointerType !== 'mouse') return;
    if (e.button !== 0 && e.button !== 2) return;
    this.isMouseDragging = true;
    this.dragRotating = false;
    this.dragButton = e.button;
    this.dragPointerId = e.pointerId;
    this.dragStartX = this.lastMouseX = e.clientX;
    this.dragStartY = this.lastMouseY = e.clientY;
    try {
      this.targetEl?.setPointerCapture?.(e.pointerId);
    } catch {
      /* capture unsupported (tests / old browsers) */
    }
  }

  private handleMouseUp(e: PointerEvent): void {
    if (!this.isMouseDragging) return;
    if (e.pointerId !== undefined && this.dragPointerId !== -1 && e.pointerId !== this.dragPointerId) return;
    // Right-click without dragging = gadget; right-drag = camera only.
    if (e.type === 'pointerup' && this.dragButton === 2 && !this.dragRotating) {
      this.pendingGadgetPress = true;
    }
    this.endDrag();
  }

  private endDrag(): void {
    if (this.dragPointerId !== -1) {
      try {
        if (this.targetEl?.hasPointerCapture?.(this.dragPointerId)) {
          this.targetEl.releasePointerCapture(this.dragPointerId);
        }
      } catch {
        /* ignore */
      }
    }
    this.isMouseDragging = false;
    this.dragRotating = false;
    this.dragButton = -1;
    this.dragPointerId = -1;
  }

  private handleMouseMove(e: PointerEvent): void {
    if (document.pointerLockElement && document.pointerLockElement === this.targetEl) {
      const sx = (this.invertX ? -1 : 1) * this.sensitivity;
      const sy = (this.invertY ? -1 : 1) * this.sensitivity;
      this.pendingYawDelta -= e.movementX * 0.004 * sx;
      this.pendingPitchDelta -= e.movementY * 0.003 * sy;
      return;
    }
    if (!this.isMouseDragging) return;
    if (e.pointerType && e.pointerType !== 'mouse') return;
    // Safety net: no button held any more (release was swallowed) → stop dragging.
    if (typeof e.buttons === 'number' && (e.buttons & 3) === 0) {
      this.endDrag();
      return;
    }
    if (!this.dragRotating) {
      const x = e.clientX - this.dragStartX, y = e.clientY - this.dragStartY;
      const distance = Math.hypot(x, y);
      if (distance <= 4) return;
      this.dragRotating = true;
      // A fast flick can arrive in a single pointer event. Discard just the
      // four-pixel click tolerance and apply the rest to this frame.
      this.lastMouseX = this.dragStartX + 4 * x / distance;
      this.lastMouseY = this.dragStartY + 4 * y / distance;
    }
    // Clamp per-event jumps (focus changes, OS cursor warps) so the camera never whips around.
    const dx = Math.max(-80, Math.min(80, e.clientX - this.lastMouseX));
    const dy = Math.max(-80, Math.min(80, e.clientY - this.lastMouseY));
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    const sx = (this.invertX ? -1 : 1) * this.sensitivity;
    const sy = (this.invertY ? -1 : 1) * this.sensitivity;
    this.pendingYawDelta -= dx * 0.005 * sx;
    this.pendingPitchDelta -= dy * 0.004 * sy;
  }

  private handleWheel(e: WheelEvent): void {
    this.pendingZoomDelta += Math.sign(e.deltaY) * 0.8;
  }
}
