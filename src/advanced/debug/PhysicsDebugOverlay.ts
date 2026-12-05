/**
 * F3 debug overlay (dev builds or ?debug in the URL): every collider as a
 * wireframe box (green = floor, red = solid, grey = disabled) plus a small
 * readout of physics body counts.
 */
import * as THREE from 'three';
import type { AABB } from '../../core/Physics';
import type { RigidWorld } from '../physics/RigidWorld';

export class PhysicsDebugOverlay {
  private lines: THREE.LineSegments | null = null;
  private label: HTMLDivElement | null = null;
  private visible = false;
  private labelTimer = 0;
  private boundKey = (e: KeyboardEvent) => {
    if (e.code === 'F3') {
      e.preventDefault();
      this.toggle();
    }
  };

  constructor(
    private scene: THREE.Scene,
    private getColliders: () => readonly AABB[],
    private world: RigidWorld
  ) {
    window.addEventListener('keydown', this.boundKey);
  }

  static isAllowed(): boolean {
    return Boolean(import.meta.env?.DEV) || /[?&]debug\b/.test(window.location.search);
  }

  toggle(): void {
    this.visible = !this.visible;
    if (this.visible) this.build();
    else this.clear();
  }

  isVisible(): boolean {
    return this.visible;
  }

  private build(): void {
    this.clear();
    const colliders = this.getColliders();
    const pos = new Float32Array(colliders.length * 24 * 3);
    const col = new Float32Array(colliders.length * 24 * 3);
    let o = 0;
    const floor = new THREE.Color(0x22c55e);
    const solid = new THREE.Color(0xef4444);
    const off = new THREE.Color(0x94a3b8);
    for (const c of colliders) {
      const isFloor = c.maxY - c.minY <= 1.5 && (c.maxX - c.minX) * (c.maxZ - c.minZ) >= 30;
      const color = c.enabled === false ? off : isFloor ? floor : solid;
      const xs = [c.minX, c.maxX], ys = [c.minY, c.maxY], zs = [c.minZ, c.maxZ];
      const corner = (i: number): [number, number, number] => [xs[i & 1]!, ys[(i >> 1) & 1]!, zs[(i >> 2) & 1]!];
      const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
      for (const [a, b] of edges) {
        for (const p of [corner(a!), corner(b!)]) {
          pos[o] = p[0]; pos[o + 1] = p[1]; pos[o + 2] = p[2];
          col[o] = color.r; col[o + 1] = color.g; col[o + 2] = color.b;
          o += 3;
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.8 }));
    this.lines.name = 'advanced_debug_colliders';
    this.lines.renderOrder = 999;
    this.lines.frustumCulled = false;
    this.scene.add(this.lines);

    this.label = document.createElement('div');
    this.label.style.cssText =
      'position:fixed;left:8px;bottom:8px;z-index:9999;padding:6px 10px;border-radius:8px;' +
      'background:rgba(15,23,42,.8);color:#e2e8f0;font:12px/1.4 ui-monospace,monospace;pointer-events:none';
    document.body.appendChild(this.label);
    this.labelTimer = 0;
    this.updateLabel(colliders.length);
  }

  update(dt: number): void {
    if (!this.visible) return;
    this.labelTimer += dt;
    if (this.labelTimer > 0.25) {
      this.labelTimer = 0;
      this.updateLabel(this.getColliders().length);
    }
  }

  private updateLabel(colliderCount: number): void {
    if (!this.label) return;
    this.label.textContent =
      `F3 physics · colliders ${colliderCount} · bodies ${this.world.aliveCount()} · awake ${this.world.activeCount()}`;
  }

  private clear(): void {
    if (this.lines) {
      this.scene.remove(this.lines);
      this.lines.geometry.dispose();
      (this.lines.material as THREE.Material).dispose();
      this.lines = null;
    }
    this.label?.remove();
    this.label = null;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.boundKey);
    this.clear();
  }
}
