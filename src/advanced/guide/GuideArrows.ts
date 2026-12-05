/**
 * Ground guide arrows: flowing chevrons along a NavGrid path from the player
 * to the current objective, plus a bobbing marker over the objective.
 * 2 draw calls. Re-paths at most ~3×/s, or sooner if the target moves.
 */
import * as THREE from 'three';
import type { NavGrid, NavPoint } from './NavGrid';

const MAX_ARROWS = 28;
const SPACING = 1.7;
const START_OFFSET = 1.6; // first arrow distance ahead of the player
const MAX_LENGTH = MAX_ARROWS * SPACING;
const FLOW_SPEED = 2.2; // m/s
const LIFT = 0.07; // above the floor (decal lift, no z-fighting)
const HIDE_RADIUS = 2.6;

export interface GuideTarget {
  position: THREE.Vector3;
  /** Hex colour of the arrows for this objective. */
  color?: number;
  /** Objective type (tutorial / relic / home / buy / chased). Drives C8 expert retire. */
  kind?: string;
  /** Extra path cost circles for this objective (chased mode: around the chaser). */
  avoid?: { x: number; z: number; r: number; cost?: number }[];
  /** Re-path at least this often (s). Default ~2 s. */
  repathEvery?: number;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function chevronGeometry(): THREE.BufferGeometry {
  // Flat "^" pointing along -Z (forward), 0.9 m wide, built from 2 thin bars.
  const shape = new THREE.Shape();
  const w = 0.46, t = 0.17, d = 0.42;
  shape.moveTo(0, d);
  shape.lineTo(w, 0);
  shape.lineTo(w - t, -t * 0.9);
  shape.lineTo(0, d - t * 1.25);
  shape.lineTo(-(w - t), -t * 0.9);
  shape.lineTo(-w, 0);
  shape.closePath();
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2); // lie flat, tip toward -Z
  return g;
}

export class GuideArrows {
  readonly group = new THREE.Group();
  private arrows: THREE.InstancedMesh;
  private marker: THREE.Mesh;
  private mat: THREE.MeshBasicMaterial;
  private path: NavPoint[] = [];
  private cum: number[] = [];
  private repathTimer = 0;
  private lastTarget = new THREE.Vector3(Infinity, 0, 0);
  private lastFrom = new THREE.Vector3(Infinity, 0, 0);
  private flow = 0;
  private t = 0;
  enabled = true;
  /** 0..1 visibility multiplier (C8 fade for experts). 0 hides without clearing state. */
  alpha = 1;
  /** For tests/debug: whether the last search reached the target. */
  lastReached = false;

  constructor(private grid: NavGrid) {
    this.group.name = 'advanced_guide';
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffd34d,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.arrows = new THREE.InstancedMesh(chevronGeometry(), this.mat, MAX_ARROWS);
    this.arrows.name = 'advanced_guide_arrows';
    this.arrows.frustumCulled = false;
    this.arrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.arrows.count = 0;
    this.arrows.renderOrder = 2;

    const shaft = new THREE.CylinderGeometry(0.12, 0.12, 0.6, 8).translate(0, 0.62, 0);
    const tip = new THREE.ConeGeometry(0.34, 0.5, 8).rotateX(Math.PI).translate(0, 0.08, 0);
    const markerGeo = new THREE.BufferGeometry();
    // Merge manually (avoid an extra import): positions + normals only.
    const parts = [shaft.toNonIndexed(), tip.toNonIndexed()];
    const pos = new Float32Array(parts.reduce((n, p) => n + p.attributes.position!.array.length, 0));
    const nor = new Float32Array(pos.length);
    let o = 0;
    for (const p of parts) {
      pos.set(p.attributes.position!.array as Float32Array, o);
      nor.set(p.attributes.normal!.array as Float32Array, o);
      o += p.attributes.position!.array.length;
    }
    markerGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    markerGeo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    this.marker = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: 0xffd34d }));
    this.marker.name = 'advanced_guide_marker';
    this.marker.visible = false;

    this.group.add(this.arrows, this.marker);
  }

  get arrowCount(): number {
    return this.arrows.count;
  }

  get currentPath(): readonly NavPoint[] {
    return this.path;
  }

  update(dt: number, from: THREE.Vector3, target: GuideTarget | null): void {
    this.t += dt;
    if (!this.enabled || this.alpha <= 0.01 || !target || from.distanceTo(target.position) < HIDE_RADIUS) {
      this.arrows.count = 0;
      this.marker.visible = false;
      this.path = [];
      return;
    }
    this.mat.opacity = 0.92 * this.alpha;
    const markerMat = this.marker.material as THREE.MeshBasicMaterial;
    markerMat.transparent = this.alpha < 1;
    markerMat.opacity = this.alpha;
    if (target.color !== undefined) {
      this.mat.color.setHex(target.color);
      (this.marker.material as THREE.MeshBasicMaterial).color.setHex(target.color);
    }

    // A* on the full map can take tens of ms on slow devices, so only re-path when
    // needed: target moved, player left the route, or a slow 2 s refresh.
    this.repathTimer -= dt;
    const targetMoved = this.lastTarget.distanceToSquared(target.position) > 1.0;
    const offRoute = this.repathTimer <= 0 && this.distanceToPath(from) > 2.5;
    const every = target.repathEvery ?? 2;
    if (this.path.length === 0 || targetMoved || offRoute || this.repathTimer <= 0.35 - every) {
      const avoid = target.avoid ?? [];
      this.grid.withTempAvoid(avoid, () => this.repath(from, target.position));
    }

    // Marker over the objective.
    this.marker.visible = true;
    this.marker.position.set(target.position.x, target.position.y + 2.2 + Math.sin(this.t * 4) * 0.22, target.position.z);
    this.marker.rotation.y = this.t * 2;

    this.layoutArrows(dt, from);
  }

  private repath(from: THREE.Vector3, to: THREE.Vector3): void {
    this.repathTimer = 0.35;
    this.lastTarget.copy(to);
    this.lastFrom.copy(from);
    const res = this.grid.findPath(from.x, from.y, from.z, to.x, to.y, to.z);
    this.lastReached = res.reached;
    this.path = res.points;
    if (this.path.length > 0) {
      // Start exactly at the player so the first segment isn't offset by cell snapping.
      this.path[0] = { x: from.x, y: this.path[0]!.y, z: from.z };
    }
    this.cum = [0];
    for (let i = 1; i < this.path.length; i++) {
      const a = this.path[i - 1]!, b = this.path[i]!;
      this.cum.push(this.cum[i - 1]! + Math.hypot(b.x - a.x, b.z - a.z));
    }
  }

  private layoutArrows(dt: number, from: THREE.Vector3): void {
    const total = this.cum[this.cum.length - 1] ?? 0;
    if (this.path.length < 2 || total < 0.5) {
      this.arrows.count = 0;
      return;
    }
    // Keep the path anchored to where the player is now.
    this.path[0] = { x: from.x, y: this.path[0]!.y, z: from.z };
    const a0 = this.path[0]!, a1 = this.path[1]!;
    const d01 = Math.hypot(a1.x - a0.x, a1.z - a0.z);
    const shift = d01 - (this.cum[1]! - this.cum[0]!);
    // (cum values after index 0 shift together with the first segment length)
    const len = Math.min(MAX_LENGTH, total + shift);

    this.flow = (this.flow + dt * FLOW_SPEED) % SPACING;
    let count = 0;
    let seg = 1;
    for (let d = START_OFFSET + this.flow; d < len - 0.6 && count < MAX_ARROWS; d += SPACING) {
      // Find the segment containing distance d.
      while (seg < this.path.length - 1 && this.cumAt(seg, shift) < d) seg++;
      const pa = this.path[seg - 1]!, pb = this.path[seg]!;
      const segStart = this.cumAt(seg - 1, shift);
      const segLen = Math.max(1e-4, this.cumAt(seg, shift) - segStart);
      const t = Math.min(1, Math.max(0, (d - segStart) / segLen));
      const x = pa.x + (pb.x - pa.x) * t;
      const z = pa.z + (pb.z - pa.z) * t;
      const y = (this.grid.heightAt(x, z) ?? pa.y + (pb.y - pa.y) * t) + LIFT;
      const yaw = Math.atan2(-(pb.x - pa.x), -(pb.z - pa.z));
      // Fade in near the player, fade out at the far end.
      const fadeIn = Math.min(1, (d - START_OFFSET) / 1.2 + 0.25);
      const fadeOut = Math.min(1, (len - d) / 3);
      const pulse = 1 + 0.08 * Math.sin(this.t * 5 - d * 0.9);
      const sc = Math.max(0.05, Math.min(fadeIn, fadeOut)) * pulse;
      _q.setFromAxisAngle(_up, yaw);
      _p.set(x, y, z);
      _s.set(sc, 1, sc);
      this.arrows.setMatrixAt(count++, _m.compose(_p, _q, _s));
    }
    this.arrows.count = count;
    this.arrows.instanceMatrix.needsUpdate = true;
  }

  /** Horizontal distance from a point to the current route polyline (skips the live first segment). */
  private distanceToPath(p: THREE.Vector3): number {
    let best = Infinity;
    for (let i = 2; i < this.path.length; i++) {
      const a = this.path[i - 1]!, b = this.path[i]!;
      const abx = b.x - a.x, abz = b.z - a.z;
      const l2 = abx * abx + abz * abz || 1e-6;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.z - a.z) * abz) / l2));
      best = Math.min(best, Math.hypot(p.x - (a.x + abx * t), p.z - (a.z + abz * t)));
    }
    if (this.path.length >= 2) {
      // Close to the first waypoint also counts as on-route.
      const w = this.path[1]!;
      best = Math.min(best, Math.max(0, Math.hypot(p.x - w.x, p.z - w.z) - 6));
    }
    return best;
  }

  private cumAt(i: number, shift: number): number {
    return i === 0 ? 0 : this.cum[i]! + shift;
  }

  dispose(): void {
    this.arrows.geometry.dispose();
    this.mat.dispose();
    this.marker.geometry.dispose();
    (this.marker.material as THREE.Material).dispose();
  }
}
