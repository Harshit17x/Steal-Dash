export interface InputSnapshot {
  moveX: number;
  moveZ: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  gadgetPressed: boolean;
  interactPressed: boolean;
  emotePressed: boolean;
  cameraYawDelta: number;
  cameraPitchDelta: number;
  cameraZoomDelta: number;
}

export class InputManager {
  private keys = new Set<string>();
  private virtualStickX = 0;
  private virtualStickZ = 0;
  private virtualJumpHeld = false;

  private pendingJumpPress = false;
  private pendingGadgetPress = false;
  private pendingInteractPress = false;
  private pendingEmotePress = false;
  private pendingYawDelta = 0;
  private pendingPitchDelta = 0;
  private pendingZoomDelta = 0;

  private isMouseDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private isTouchDevice = false;
  private targetEl: HTMLElement | null = null;
  private onTouchDetectedCallback: (() => void) | null = null;

  private boundKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
  private boundKeyUp = (e: KeyboardEvent) => this.handleKeyUp(e);
  private boundMouseDown = (e: MouseEvent) => this.handleMouseDown(e);
  private boundMouseMove = (e: MouseEvent) => this.handleMouseMove(e);
  private boundMouseUp = () => {
    this.isMouseDragging = false;
  };
  private boundWheel = (e: WheelEvent) => this.handleWheel(e);
  private boundContextMenu = (e: MouseEvent) => e.preventDefault();
  private boundBlur = () => {
    this.keys.clear();
    this.isMouseDragging = false;
    this.virtualStickX = 0;
    this.virtualStickZ = 0;
    this.virtualJumpHeld = false;
  };

  attach(canvas: HTMLElement, onTouchDetected?: () => void): void {
    this.targetEl = canvas;
    this.onTouchDetectedCallback = onTouchDetected ?? null;

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    canvas.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mousemove', this.boundMouseMove);
    window.addEventListener('mouseup', this.boundMouseUp);
    canvas.addEventListener('wheel', this.boundWheel, { passive: true });
    canvas.addEventListener('contextmenu', this.boundContextMenu);

    if (typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0)) {
      this.markTouchActive();
    }
  }

  detach(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    if (this.targetEl) {
      this.targetEl.removeEventListener('mousedown', this.boundMouseDown);
      this.targetEl.removeEventListener('wheel', this.boundWheel);
      this.targetEl.removeEventListener('contextmenu', this.boundContextMenu);
    }
    window.removeEventListener('mousemove', this.boundMouseMove);
    window.removeEventListener('mouseup', this.boundMouseUp);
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

  triggerEmote(): void {
    this.pendingEmotePress = true;
  }

  addTouchLookDelta(dx: number, dy: number): void {
    this.pendingYawDelta -= dx * 0.0055;
    this.pendingPitchDelta -= dy * 0.0045;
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
      cameraYawDelta: this.pendingYawDelta,
      cameraPitchDelta: this.pendingPitchDelta,
      cameraZoomDelta: this.pendingZoomDelta,
    };

    this.pendingJumpPress = false;
    this.pendingGadgetPress = false;
    this.pendingInteractPress = false;
    this.pendingEmotePress = false;
    this.pendingYawDelta = 0;
    this.pendingPitchDelta = 0;
    this.pendingZoomDelta = 0;

    return snap;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.code === 'Space' && !e.repeat) {
      this.pendingJumpPress = true;
    }
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') && !e.repeat) {
      this.pendingGadgetPress = true;
    }
    if (e.code === 'KeyF' && !e.repeat) {
      this.pendingInteractPress = true;
    }
    if (e.code === 'KeyG' && !e.repeat) {
      this.pendingEmotePress = true;
    }
    this.keys.add(e.code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handleMouseDown(e: MouseEvent): void {
    if (e.button === 0 || e.button === 2) {
      this.isMouseDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
    if (e.button === 2) {
      this.pendingGadgetPress = true;
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    if (document.pointerLockElement === this.targetEl) {
      this.pendingYawDelta -= e.movementX * 0.004;
      this.pendingPitchDelta -= e.movementY * 0.003;
      return;
    }
    if (!this.isMouseDragging) return;
    const dx = e.clientX - this.lastMouseX;
    const dy = e.clientY - this.lastMouseY;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    this.pendingYawDelta -= dx * 0.005;
    this.pendingPitchDelta -= dy * 0.004;
  }

  private handleWheel(e: WheelEvent): void {
    this.pendingZoomDelta += Math.sign(e.deltaY) * 0.8;
  }
}
