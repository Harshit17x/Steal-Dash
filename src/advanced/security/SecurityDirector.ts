/**
 * V4 D3 SecurityDirector — vault security that actually protects the loot.
 *
 * Alert levels per vault:
 *   0 calm        nobody noticed you
 *   1 suspicious  the door camera or the sweeping spotlight saw you (decays)
 *   2 alarm       you cracked the cage while calm → the exit shutter slams
 *                 for `lockSec` (wait it out, or take the vent)
 *   3 lockdown    you cracked the cage while suspicious → the shutter stays
 *                 shut while you hold the vault's relic: the vent is the only
 *                 way out, and it drops you at the vault door in the zone
 *                 street — where the door guards stand (and the Warden in Z3).
 *
 * The fast exit (over the hub wall into the safe zone) is therefore only free
 * for players who sneak past the camera + spotlight. Pure logic + small
 * instanced visuals; main.ts wires events (audio, guards, Warden, toasts).
 */
import * as THREE from 'three';
import type { AABB } from '../../core/Physics';
import type { CourseDef, CourseOpening } from '../../data/courseConfig';

export type AlertLevel = 0 | 1 | 2 | 3;
export const ALERT_NAMES = ['calm', 'suspicious', 'alarm', 'lockdown'] as const;

/** Timed lockdown after a calm crack (s), by zone. */
export const ALARM_LOCK_SEC: Record<1 | 2 | 3, number> = { 1: 10, 2: 14, 3: 18 };
/** Suspicion fades after this long unseen (s). */
export const SUSPICION_DECAY_SEC = 20;
/** Seconds the camera must see you (cumulative, decays) to turn suspicious. */
export const CAMERA_SPOT_SEC = 0.6;
const CAM_RANGE = 11;
const CAM_BLIND = 3.2;
const CAM_HALF_FOV = (22 * Math.PI) / 180;
const CAM_SWEEP = (50 * Math.PI) / 180;
const CAM_PERIOD = 6;
const SPOT_RADIUS = 1.5;
const SPOT_PERIOD = 7;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface VaultSecurityDef {
  courseId: string;
  zone: 1 | 2 | 3;
  /** Door camera (mounted above the door, looking into the vault). */
  cam: Vec3 & { yaw: number };
  /** Spotlight sweeps between a and b on the floor of the first pieces. */
  spot: { a: Vec3; b: Vec3 };
  /** Exit opening blocker (enabled while locked). */
  shutter: AABB;
  /** Entrance blocker (Heat: timed doors). */
  door: AABB;
  /** Vent hatch on the cage platform. */
  vent: Vec3;
  /** Where the vent drops you: outside the vault door, in the zone street. */
  outlet: Vec3 & { yaw: number };
  lockSec: number;
}

/** Inward unit normal for an opening side ('n' = −Z wall). */
function inward(side: CourseOpening['side']): { x: number; z: number } {
  return side === 'n' ? { x: 0, z: 1 } : side === 's' ? { x: 0, z: -1 } : side === 'w' ? { x: 1, z: 0 } : { x: -1, z: 0 };
}

function openingPoint(c: CourseDef, o: CourseOpening, out: number): { x: number; z: number } {
  const s = c.shell;
  if (o.side === 'n') return { x: o.center, z: s.minZ - out };
  if (o.side === 's') return { x: o.center, z: s.maxZ + out };
  if (o.side === 'w') return { x: s.minX - out, z: o.center };
  return { x: s.maxX + out, z: o.center };
}

/** Derive the K5 security layout of a vault from its course definition. */
export function buildSecurityDef(c: CourseDef): VaultSecurityDef {
  const nIn = inward(c.door.side);
  const door = openingPoint(c, c.door, 0);
  const cam = { x: door.x + nIn.x * 0.4, y: c.door.bottom + c.door.height + 0.6, z: door.z + nIn.z * 0.4, yaw: Math.atan2(nIn.x, nIn.z) };
  // Spotlight sweeps hops 1 → 3. The start pad stays a safe spot to read the pattern.
  const p1 = c.pieces[Math.min(1, c.pieces.length - 1)]!;
  const p3 = c.pieces[Math.min(3, c.pieces.length - 1)]!;
  const spot = { a: { x: p1.x, y: p1.y, z: p1.z }, b: { x: p3.x, y: p3.y, z: p3.z } };
  // Shutter fills the exit hole (wall thickness + margin).
  const e = c.exit;
  const ex = openingPoint(c, e, 0);
  const alongX = e.side === 'n' || e.side === 's';
  const shutter: AABB = alongX
    ? { minX: e.center - e.width / 2, maxX: e.center + e.width / 2, minY: e.bottom, maxY: e.bottom + e.height, minZ: ex.z - 0.45, maxZ: ex.z + 0.45, enabled: false }
    : { minX: ex.x - 0.45, maxX: ex.x + 0.45, minY: e.bottom, maxY: e.bottom + e.height, minZ: e.center - e.width / 2, maxZ: e.center + e.width / 2, enabled: false };
  const dIn = openingPoint(c, c.door, 0);
  const dAlongX = c.door.side === 'n' || c.door.side === 's';
  const dd = c.door;
  const doorBox: AABB = dAlongX
    ? { minX: dd.center - dd.width / 2, maxX: dd.center + dd.width / 2, minY: dd.bottom, maxY: dd.bottom + dd.height, minZ: dIn.z - 0.45, maxZ: dIn.z + 0.45, enabled: false }
    : { minX: dIn.x - 0.45, maxX: dIn.x + 0.45, minY: dd.bottom, maxY: dd.bottom + dd.height, minZ: dd.center - dd.width / 2, maxZ: dd.center + dd.width / 2, enabled: false };
  // Vent hatch: on the cage piece, on the side away from the exit.
  const cage = c.pieces.find((p) => p.kind === 'cage') ?? c.pieces[c.pieces.length - 1]!;
  const eIn = inward(e.side);
  const vent = {
    x: cage.x + eIn.x * (cage.w / 2 - 0.5) + (alongX ? cage.w / 2 - 0.5 : 0),
    y: cage.y,
    z: cage.z + eIn.z * (cage.d / 2 - 0.5) + (alongX ? 0 : cage.d / 2 - 0.5),
  };
  const out = openingPoint(c, c.door, 3);
  const outlet = { x: out.x, y: 0.05, z: out.z, yaw: Math.atan2(-nIn.x, -nIn.z) };
  return { courseId: c.id, zone: c.zone, cam, spot, shutter, door: doorBox, vent, outlet, lockSec: ALARM_LOCK_SEC[c.zone] };
}

export interface SecurityPlayer {
  x: number;
  y: number;
  z: number;
  /** Course id of the vault the player is inside (null outside). */
  insideCourseId: string | null;
  /** Cloaked / respawning: cameras can't see. */
  hidden: boolean;
  /** Is the player holding a relic from vault `courseId`? */
  carrying: (courseId: string) => boolean;
}

export interface SecurityEvents {
  onLevel?: (def: VaultSecurityDef, level: AlertLevel, prev: AlertLevel) => void;
  onShutter?: (def: VaultSecurityDef, closed: boolean) => void;
}

interface VaultSec {
  def: VaultSecurityDef;
  level: AlertLevel;
  seen: number;
  unseenT: number;
  lockT: number;
  camYaw: number;
  spotT: number;
  spotX: number;
  spotZ: number;
}

export class SecurityDirector {
  /** Shutter colliders (enabled while an exit is sealed). Add to the level colliders. */
  readonly colliders: AABB[];
  private vaults: VaultSec[];
  private byId = new Map<string, VaultSec>();
  private time = 0;
  /** V4 D4 Heat: camera range multiplier (Motion Sensors). */
  camRangeMult = 1;
  /** V4 D4 Heat: timed doors (null = always open). */
  doorCycle: { openSec: number; closedSec: number } | null = null;
  /** V4 D4 Heat: chance a calm crack still triggers lockdown (Decoy Cages). */
  decoyChance = 0;
  /** Door blockers (timed doors). Add to the level colliders. */
  readonly doorColliders: AABB[];

  constructor(readonly defs: readonly VaultSecurityDef[], private events: SecurityEvents = {}) {
    this.vaults = defs.map((def) => ({ def, level: 0, seen: 0, unseenT: 0, lockT: 0, camYaw: def.cam.yaw, spotT: 0, spotX: def.spot.a.x, spotZ: def.spot.a.z }));
    for (const v of this.vaults) this.byId.set(v.def.courseId, v);
    this.colliders = this.vaults.map((v) => v.def.shutter);
    this.doorColliders = this.vaults.map((v) => v.def.door);
  }

  /** Is the timed door open right now (always true without the Timed Doors mutator)? */
  doorOpen(courseId: string): boolean {
    return this.byId.get(courseId)?.def.door.enabled !== true;
  }

  /** Seconds until the timed door flips state (0 without the mutator). */
  doorFlipIn(): number {
    if (!this.doorCycle) return 0;
    const cyc = this.doorCycle.openSec + this.doorCycle.closedSec;
    const t = this.time % cyc;
    return t < this.doorCycle.openSec ? this.doorCycle.openSec - t : cyc - t;
  }

  level(courseId: string): AlertLevel {
    return this.byId.get(courseId)?.level ?? 0;
  }

  lockRemaining(courseId: string): number {
    const v = this.byId.get(courseId);
    if (!v) return 0;
    return v.level === 3 ? Infinity : v.level === 2 ? v.lockT : 0;
  }

  isSealed(courseId: string): boolean {
    return this.byId.get(courseId)?.def.shutter.enabled === true;
  }

  def(courseId: string): VaultSecurityDef | null {
    return this.byId.get(courseId)?.def ?? null;
  }

  camYaw(courseId: string): number {
    return this.byId.get(courseId)?.camYaw ?? 0;
  }

  spotPos(courseId: string): { x: number; z: number } | null {
    const v = this.byId.get(courseId);
    return v ? { x: v.spotX, z: v.spotZ } : null;
  }

  /** The cage relic was taken: the alarm goes off. */
  onCrack(courseId: string, rng: () => number = Math.random): AlertLevel {
    const v = this.byId.get(courseId);
    if (!v) return 0;
    if (v.level >= 1 || (this.decoyChance > 0 && rng() < this.decoyChance)) this.setLevel(v, 3);
    else {
      v.lockT = v.def.lockSec;
      this.setLevel(v, 2);
    }
    return v.level;
  }

  /** The player fell / was zapped and the relic went back into the cage. */
  onLootReturned(courseId: string): void {
    const v = this.byId.get(courseId);
    if (v && v.level >= 2) this.setLevel(v, 1);
  }

  /** The player used the vent: returns where to put them (null if the vent is shut). */
  useVent(courseId: string): (Vec3 & { yaw: number }) | null {
    const v = this.byId.get(courseId);
    if (!v || v.level < 2) return null;
    this.setLevel(v, 1); // they're out; the vault stays wary
    return v.def.outlet;
  }

  update(dt: number, p: SecurityPlayer): void {
    this.time += dt;
    const cyc = this.doorCycle ? this.doorCycle.openSec + this.doorCycle.closedSec : 0;
    const doorShut = this.doorCycle ? this.time % cyc >= this.doorCycle.openSec : false;
    for (const v of this.vaults) {
      const d = v.def;
      // Timed doors never shut on a player standing in the doorway.
      const inDoor = p.x > d.door.minX - 0.45 && p.x < d.door.maxX + 0.45 && p.z > d.door.minZ - 0.45 && p.z < d.door.maxZ + 0.45 && p.y < d.door.maxY;
      if (doorShut !== d.door.enabled && !(doorShut && inDoor)) d.door.enabled = doorShut;
      // Camera sweep + spotlight ping-pong (always animate for the visuals).
      v.camYaw = d.cam.yaw + Math.sin((this.time * 2 * Math.PI) / CAM_PERIOD) * CAM_SWEEP;
      v.spotT = 0.5 - 0.5 * Math.cos((this.time * 2 * Math.PI) / SPOT_PERIOD);
      v.spotX = d.spot.a.x + (d.spot.b.x - d.spot.a.x) * v.spotT;
      v.spotZ = d.spot.a.z + (d.spot.b.z - d.spot.a.z) * v.spotT;

      const inside = p.insideCourseId === d.courseId && !p.hidden;
      let seenNow = false;
      if (inside) {
        const dx = p.x - d.cam.x;
        const dz = p.z - d.cam.z;
        const dist = Math.hypot(dx, dz);
        // Blind spot right under the camera (the start pad by the door).
        if (dist <= CAM_RANGE * this.camRangeMult && dist > CAM_BLIND) {
          let a = Math.atan2(dx, dz) - v.camYaw;
          a = Math.atan2(Math.sin(a), Math.cos(a));
          if (Math.abs(a) <= CAM_HALF_FOV) seenNow = true;
        }
        if (Math.hypot(p.x - v.spotX, p.z - v.spotZ) <= SPOT_RADIUS && Math.abs(p.y - d.spot.a.y) < 2.5) {
          v.seen = CAMERA_SPOT_SEC; // the spotlight is instant
          seenNow = true;
        }
      }
      if (seenNow) {
        v.seen += dt;
        v.unseenT = 0;
        if (v.level === 0 && v.seen >= CAMERA_SPOT_SEC) this.setLevel(v, 1);
      } else {
        v.seen = Math.max(0, v.seen - dt * 0.5);
        v.unseenT += dt;
      }

      if (v.level === 1 && v.unseenT >= SUSPICION_DECAY_SEC) this.setLevel(v, 0);
      if (v.level === 2) {
        v.lockT -= dt;
        if (v.lockT <= 0) this.setLevel(v, 1);
      }
      // Lockdown holds while the player still has the relic and is inside; if
      // they somehow left (door route) the lockdown relaxes.
      if (v.level === 3 && !(p.carrying(d.courseId) && p.insideCourseId === d.courseId)) this.setLevel(v, 1);
    }
  }

  private setLevel(v: VaultSec, next: AlertLevel): void {
    const prev = v.level;
    if (prev === next) return;
    v.level = next;
    if (next === 1) v.unseenT = 0;
    const sealed = next >= 2;
    if (v.def.shutter.enabled !== sealed) {
      v.def.shutter.enabled = sealed;
      this.events.onShutter?.(v.def, sealed);
    }
    this.events.onLevel?.(v.def, next, prev);
  }
}

// ---------------------------------------------------------------- visuals

const LEVEL_COLORS = [0x22c55e, 0xfacc15, 0xef4444, 0xa21caf];
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/**
 * Instanced security props for every vault: camera + vision cone, spotlight
 * disc, alarm lamp, shutter, vent hatch. 6 draw calls in total.
 */
export class SecurityVisuals {
  readonly group = new THREE.Group();
  private cams: THREE.InstancedMesh;
  private cones: THREE.InstancedMesh;
  private spots: THREE.InstancedMesh;
  private lamps: THREE.InstancedMesh;
  private shutters: THREE.InstancedMesh;
  private vents: THREE.InstancedMesh;
  private shutterT: number[];
  private time = 0;

  constructor(private sec: SecurityDirector) {
    this.group.name = 'v4_security';
    const n = sec.defs.length;
    const camGeo = new THREE.BoxGeometry(0.5, 0.35, 0.7);
    this.cams = new THREE.InstancedMesh(camGeo, new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 }), n);
    const coneGeo = new THREE.ConeGeometry(Math.tan(CAM_HALF_FOV) * CAM_RANGE * 0.55, CAM_RANGE * 0.55, 16, 1, true);
    coneGeo.translate(0, -CAM_RANGE * 0.275, 0);
    coneGeo.rotateX(-Math.PI / 2 - 0.32); // point forward (+Z) and down toward the floor
    this.cones = new THREE.InstancedMesh(coneGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), n);
    this.spots = new THREE.InstancedMesh(
      new THREE.CircleGeometry(SPOT_RADIUS, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }),
      n
    );
    this.lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
    // Exit shutters (0..n-1) + timed entrance doors (n..2n-1) share one mesh.
    this.shutters = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.6, roughness: 0.35, emissive: 0x7f1d1d, emissiveIntensity: 0.25 }), n * 2);
    this.vents = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.08, 0.9), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6, emissive: 0x38bdf8, emissiveIntensity: 0 }), n);
    for (const m of [this.cams, this.cones, this.spots, this.lamps, this.shutters, this.vents]) {
      m.frustumCulled = false; // instances span the whole map
      this.group.add(m);
    }
    this.spots.renderOrder = 3;
    this.cones.renderOrder = 3;
    this.shutterT = [...sec.defs, ...sec.defs].map(() => 0);
    sec.defs.forEach((d, i) => {
      _m.makeTranslation(d.vent.x, d.vent.y + 0.04, d.vent.z);
      this.vents.setMatrixAt(i, _m);
    });
    this.vents.instanceMatrix.needsUpdate = true;
    this.update(0);
  }

  update(dt: number, cameraPos?: { x: number; z: number }, inside?:string, runner?:{x:number; z:number}): void {
    this.time += dt;
    // Instances span the map (no frustum culling): hide everything when no vault is near.
    if (cameraPos) {
      const near = this.sec.defs.some((d) => Math.hypot(d.cam.x - cameraPos.x, d.cam.z - cameraPos.z) < 45);
      this.group.visible = near;
      if (!near) return;
    }
    const flash = 0.5 + 0.5 * Math.sin(this.time * 12);
    let ventGlow = 0;
    this.sec.defs.forEach((d, i) => {
      const lvl = this.sec.level(d.courseId);
      const yaw = this.sec.camYaw(d.courseId);
      _q.setFromEuler(_e.set(0, yaw, 0));
      _m.compose(_p.set(d.cam.x, d.cam.y, d.cam.z), _q, _s.set(1, 1, 1));
      const foreground = inside===d.courseId && cameraPos && runner &&
        (d.cam.x-runner.x)*(cameraPos.x-runner.x) + (d.cam.z-runner.z)*(cameraPos.z-runner.z) > 0 &&
        Math.hypot(d.cam.x-runner.x,d.cam.z-runner.z)<7;
      this.cones.setMatrixAt(i, _m);
      if (foreground) _m.makeTranslation(0,-500,0);
      this.cams.setMatrixAt(i, _m);
      this.cones.setColorAt(i, _c.setHex(LEVEL_COLORS[lvl]!));
      const sp = this.sec.spotPos(d.courseId)!;
      _m.makeTranslation(sp.x, d.spot.a.y + 0.06, sp.z);
      this.spots.setMatrixAt(i, _m);
      _m.makeTranslation(d.cam.x, foreground ? -500 : d.cam.y + 0.55, d.cam.z);
      this.lamps.setMatrixAt(i, _m);
      _c.setHex(LEVEL_COLORS[lvl]!);
      if (lvl >= 2) _c.multiplyScalar(0.45 + 0.55 * flash);
      this.lamps.setColorAt(i, _c);
      // Shutter slides down (closed) / up into the lintel (open).
      const n = this.sec.defs.length;
      [d.shutter, d.door].forEach((b, k) => {
        const j = i + k * n;
        const target = b.enabled ? 1 : 0;
        this.shutterT[j]! += (target - this.shutterT[j]!) * Math.min(1, dt * 10);
        if (!target && this.shutterT[j]! < .01) {
          this.shutters.setMatrixAt(j,_m.makeTranslation(0,-500,0));
          return;
        }
        const h = Math.max(0.001, (b.maxY - b.minY) * this.shutterT[j]!);
        _m.compose(_p.set((b.minX + b.maxX) / 2, b.maxY - h / 2, (b.minZ + b.maxZ) / 2), _q.identity(), _s.set(b.maxX - b.minX - 0.4 > 0 ? b.maxX - b.minX - 0.2 : b.maxX - b.minX, h, b.maxZ - b.minZ - 0.4 > 0 ? b.maxZ - b.minZ - 0.2 : b.maxZ - b.minZ));
        this.shutters.setMatrixAt(j, _m);
      });
      if (lvl >= 2) ventGlow = 1;
    });
    (this.vents.material as THREE.MeshStandardMaterial).emissiveIntensity = ventGlow * (0.4 + 0.6 * flash);
    for (const m of [this.cams, this.cones, this.spots, this.lamps, this.shutters]) m.instanceMatrix.needsUpdate = true;
    if (this.cones.instanceColor) this.cones.instanceColor.needsUpdate = true;
    if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    for (const m of [this.cams, this.cones, this.spots, this.lamps, this.shutters, this.vents]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
