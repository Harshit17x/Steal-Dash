/**
 * Secondary-motion spring for things carried on the character (relic on the
 * head, loot sack). Horizontal acceleration makes the object lag behind and
 * wobble back; a hard landing adds a forward nod. Allocation-free.
 *
 * Output angles are in the character's local frame (rig rotated by `yaw`):
 *   pitch → rotation.x (positive tips the top toward local +Z)
 *   roll  → rotation.z (positive tips the top toward local −X)
 */
export interface SwayOptions {
  /** rad per (m/s²) of acceleration. */
  gain?: number;
  /** Spring stiffness (1/s²). */
  stiffness?: number;
  /** Damping (1/s). Below 2·√stiffness it overshoots, which reads as "wobbly". */
  damping?: number;
  /** Max tilt (rad). */
  maxAngle?: number;
}

export class SpringSway {
  pitch = 0;
  roll = 0;
  private vPitch = 0;
  private vRoll = 0;
  private prevVx = 0;
  private prevVy = 0;
  private prevVz = 0;
  private primed = false;
  private readonly gain: number;
  private readonly k: number;
  private readonly c: number;
  private readonly maxAngle: number;

  constructor(opts: SwayOptions = {}) {
    this.gain = opts.gain ?? 0.028;
    this.k = opts.stiffness ?? 120;
    this.c = opts.damping ?? 9;
    this.maxAngle = opts.maxAngle ?? 0.45;
  }

  reset(): void {
    this.pitch = this.roll = this.vPitch = this.vRoll = 0;
    this.primed = false;
  }

  update(dt: number, vx: number, vy: number, vz: number, yaw: number): void {
    if (dt <= 0) return;
    if (!this.primed) {
      this.prevVx = vx;
      this.prevVy = vy;
      this.prevVz = vz;
      this.primed = true;
    }
    // Acceleration, clamped so teleports/respawns don't fling the object.
    const lim = 60;
    const ax = clamp((vx - this.prevVx) / dt, -lim, lim);
    const az = clamp((vz - this.prevVz) / dt, -lim, lim);
    const landing = this.prevVy < -4 && vy > this.prevVy + 3 ? Math.min(1, -this.prevVy / 18) : 0;
    this.prevVx = vx;
    this.prevVy = vy;
    this.prevVz = vz;

    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    const aLocalZ = ax * s + az * c;
    const aLocalX = ax * c - az * s;

    // Inertia: the top lags opposite to acceleration.
    const targetPitch = clamp(-aLocalZ * this.gain, -this.maxAngle, this.maxAngle);
    const targetRoll = clamp(aLocalX * this.gain, -this.maxAngle, this.maxAngle);
    if (landing > 0) this.vPitch += landing * 6;

    // Semi-implicit Euler, sub-stepped for stability at low frame rates.
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.vPitch += ((targetPitch - this.pitch) * this.k - this.vPitch * this.c) * h;
      this.vRoll += ((targetRoll - this.roll) * this.k - this.vRoll * this.c) * h;
      this.pitch += this.vPitch * h;
      this.roll += this.vRoll * h;
    }
    this.pitch = clamp(this.pitch, -this.maxAngle, this.maxAngle);
    this.roll = clamp(this.roll, -this.maxAngle, this.maxAngle);
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
