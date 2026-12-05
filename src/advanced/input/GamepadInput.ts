/**
 * Standard-mapping gamepad support, fed through InputManager's existing
 * virtual-input API (the same path the mobile controls use), so no changes
 * to InputManager are needed.
 *
 * Left stick / D-pad: move · A: jump · X or RB: gadget · B: interact ·
 * Y: emote · Right stick: camera.
 */
export interface VirtualInputTarget {
  setVirtualStick(x: number, z: number): void;
  setVirtualJump(held: boolean): void;
  triggerGadget(): void;
  triggerInteract(): void;
  /** Optional hold-style interact (hold-to-steal). */
  setVirtualInteract?(held: boolean): void;
  triggerEmote(): void;
  addTouchLookDelta(dx: number, dy: number): void;
}

const DEADZONE = 0.18;
/** Pixels-equivalent per second at full right-stick deflection (≈ 3 rad/s yaw). */
const LOOK_PX_PER_SEC = 560;

export function applyDeadzone(x: number, y: number, dz = DEADZONE): [number, number] {
  const mag = Math.hypot(x, y);
  if (mag < dz) return [0, 0];
  const scaled = Math.min(1, (mag - dz) / (1 - dz));
  return [(x / mag) * scaled, (y / mag) * scaled];
}

export class GamepadInput {
  private prevButtons: boolean[] = [];
  private stickActive = false;
  private jumpHeld = false;
  private interactHeld = false;
  private announced = new Set<number>();
  connected = false;

  constructor(
    private target: VirtualInputTarget,
    private onConnect?: (name: string) => void
  ) {}

  /** Call once per frame. dt in seconds. */
  update(dt: number): void {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    let pad: Gamepad | null = null;
    for (const p of pads) {
      if (p && p.connected) {
        pad = p;
        break;
      }
    }
    this.connected = Boolean(pad);
    if (!pad) {
      this.release();
      return;
    }
    if (!this.announced.has(pad.index)) {
      this.announced.add(pad.index);
      this.onConnect?.(pad.id);
    }

    const btn = (i: number) => Boolean(pad!.buttons[i]?.pressed);
    const pressedEdge = (i: number) => btn(i) && !this.prevButtons[i];

    // Movement: stick, or D-pad as fallback.
    let [mx, mz] = applyDeadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    if (mx === 0 && mz === 0) {
      mx = (btn(15) ? 1 : 0) - (btn(14) ? 1 : 0);
      mz = (btn(13) ? 1 : 0) - (btn(12) ? 1 : 0);
    }
    if (mx !== 0 || mz !== 0) {
      this.target.setVirtualStick(mx, mz);
      this.stickActive = true;
    } else if (this.stickActive) {
      // Release once so we don't fight the touch joystick.
      this.target.setVirtualStick(0, 0);
      this.stickActive = false;
    }

    const jump = btn(0);
    if (jump !== this.jumpHeld) {
      this.target.setVirtualJump(jump);
      this.jumpHeld = jump;
    }
    if (pressedEdge(2) || pressedEdge(5)) this.target.triggerGadget();
    if (this.target.setVirtualInteract) {
      const bHeld = Boolean(pad.buttons[1]?.pressed);
      if (bHeld !== this.interactHeld) {
        this.interactHeld = bHeld;
        this.target.setVirtualInteract(bHeld);
      }
    } else if (pressedEdge(1)) this.target.triggerInteract();
    if (pressedEdge(3)) this.target.triggerEmote();

    const [lx, ly] = applyDeadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
    if (lx !== 0 || ly !== 0) {
      // Squared response curve: precise aim near centre, fast at the edge.
      const k = LOOK_PX_PER_SEC * dt;
      this.target.addTouchLookDelta(lx * Math.abs(lx) * k, ly * Math.abs(ly) * k * 0.7);
    }

    this.prevButtons.length = pad.buttons.length;
    for (let i = 0; i < pad.buttons.length; i++) this.prevButtons[i] = btn(i);
  }

  /** Rumble the first connected pad (Chrome/Edge 'dual-rumble'). */
  rumble(durationMs: number, strong: number, weak: number): void {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    for (const p of navigator.getGamepads()) {
      const act = (p as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }) | null)
        ?.vibrationActuator;
      if (act?.playEffect) {
        act.playEffect('dual-rumble', { duration: durationMs, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
        return;
      }
    }
  }

  private release(): void {
    if (this.stickActive) {
      this.target.setVirtualStick(0, 0);
      this.stickActive = false;
    }
    if (this.jumpHeld) {
      this.target.setVirtualJump(false);
      this.jumpHeld = false;
    }
    if (this.interactHeld) {
      this.target.setVirtualInteract?.(false);
      this.interactHeld = false;
    }
  }
}
