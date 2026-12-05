/**
 * Instanced rendering for C1 guards.
 *
 * Each guard kind's parts (from guards.glb) are merged into one geometry and
 * drawn as one InstancedMesh: ≤ 1 draw call per kind that is on screen, plus
 * one for every vision cone. Limbs swing around their pivots in the vertex
 * shader (per-vertex pivot + swing sign, per-instance gait phase), the drone
 * rotor spins, and the siren glows red while hunting (≤ 2 Hz pulse, steady
 * with Reduce Flashing).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Guard, GuardKind, GuardSystem } from './GuardSystem';

const KINDS: GuardKind[] = ['bot', 'dog', 'drone'];

/** limb swing sign, rotor flag, siren flag per part suffix. */
const PART_RIG: Record<string, [number, number, number]> = {
  guard_bot_leg_l: [1, 0, 0],
  guard_bot_leg_r: [-1, 0, 0],
  guard_bot_arm_l: [-0.8, 0, 0],
  guard_bot_arm_r: [0.8, 0, 0],
  guard_bot_siren: [0, 0, 1],
  guard_dog_leg_fl: [1, 0, 0],
  guard_dog_leg_br: [1, 0, 0],
  guard_dog_leg_fr: [-1, 0, 0],
  guard_dog_leg_bl: [-1, 0, 0],
  guard_dog_siren: [0, 0, 1],
  guard_drone_rotor: [0, 1, 0],
  guard_drone_siren: [0, 0, 1],
};

/** Box stand-ins when guards.glb is missing: [name, pivot, size, offset-from-pivot]. */
type Box = [string, [number, number, number], [number, number, number], [number, number, number]];
const FALLBACK: Record<GuardKind, Box[]> = {
  bot: [
    ['guard_bot_torso', [0, 1.15, 0], [0.8, 0.7, 0.5], [0, 0, 0]],
    ['guard_bot_head', [0, 1.8, 0], [0.5, 0.45, 0.45], [0, 0, 0]],
    ['guard_bot_arm_l', [-0.52, 1.48, 0], [0.22, 0.7, 0.22], [0, -0.34, 0]],
    ['guard_bot_arm_r', [0.52, 1.48, 0], [0.22, 0.7, 0.22], [0, -0.34, 0]],
    ['guard_bot_leg_l', [-0.2, 0.78, 0], [0.26, 0.78, 0.28], [0, -0.39, 0]],
    ['guard_bot_leg_r', [0.2, 0.78, 0], [0.26, 0.78, 0.28], [0, -0.39, 0]],
    ['guard_bot_siren', [0, 2.08, 0], [0.18, 0.14, 0.18], [0, 0, 0]],
  ],
  dog: [
    ['guard_dog_torso', [0, 0.62, 0], [0.42, 0.34, 0.9], [0, 0, 0]],
    ['guard_dog_head', [0, 0.86, -0.54], [0.32, 0.3, 0.36], [0, 0, 0]],
    ['guard_dog_leg_fl', [-0.18, 0.44, -0.28], [0.12, 0.44, 0.12], [0, -0.22, 0]],
    ['guard_dog_leg_fr', [0.18, 0.44, -0.28], [0.12, 0.44, 0.12], [0, -0.22, 0]],
    ['guard_dog_leg_bl', [-0.18, 0.44, 0.28], [0.12, 0.44, 0.12], [0, -0.22, 0]],
    ['guard_dog_leg_br', [0.18, 0.44, 0.28], [0.12, 0.44, 0.12], [0, -0.22, 0]],
    ['guard_dog_siren', [0, 0.9, -0.05], [0.12, 0.1, 0.12], [0, 0, 0]],
  ],
  drone: [
    ['guard_drone_torso', [0, 1.35, 0], [0.6, 0.4, 0.6], [0, 0, 0]],
    ['guard_drone_rotor', [0, 1.66, 0], [1.1, 0.04, 0.12], [0, 0, 0]],
    ['guard_drone_fin_l', [-0.48, 1.35, 0], [0.3, 0.06, 0.24], [0, 0, 0]],
    ['guard_drone_fin_r', [0.48, 1.35, 0], [0.3, 0.06, 0.24], [0, 0, 0]],
    ['guard_drone_siren', [0, 1.74, 0], [0.14, 0.1, 0.14], [0, 0, 0]],
  ],
};

export function buildGuardGeometry(kind: GuardKind, parts?: Map<string, THREE.Mesh>): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  const prefix = `guard_${kind}_`;
  const fromGlb = parts ? [...parts.values()].filter((m) => m.name.startsWith(prefix)) : [];
  if (fromGlb.length > 0) {
    for (const m of fromGlb) {
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone());
      pieces.push(rigPiece(g, m.name, m.position.x, m.position.y, m.position.z));
    }
  } else {
    for (const [name, pivot, size, off] of FALLBACK[kind]) {
      const g = new THREE.BoxGeometry(size[0], size[1], size[2]).toNonIndexed();
      g.translate(off[0], off[1], off[2]);
      pieces.push(rigPiece(g, name, pivot[0], pivot[1], pivot[2]));
    }
  }
  // Keep only attributes every piece has, so they merge.
  const common = Object.keys(pieces[0]!.attributes).filter((a) => pieces.every((p) => p.getAttribute(a)));
  for (const p of pieces) for (const a of Object.keys(p.attributes)) if (!common.includes(a)) p.deleteAttribute(a);
  const merged = mergeGeometries(pieces, false) ?? pieces[0]!;
  pieces.forEach((p) => p !== merged && p.dispose());
  merged.computeBoundingSphere();
  if (merged.boundingSphere) merged.boundingSphere.radius += 1; // swinging limbs
  return merged;
}

function rigPiece(g: THREE.BufferGeometry, name: string, px: number, py: number, pz: number): THREE.BufferGeometry {
  g.translate(px, py, pz);
  const n = g.getAttribute('position').count;
  const pivot = new Float32Array(n * 3);
  const limb = new Float32Array(n * 4);
  const rig = PART_RIG[name] ?? [0, 0, 0];
  for (let i = 0; i < n; i++) {
    pivot[i * 3] = px;
    pivot[i * 3 + 1] = py;
    pivot[i * 3 + 2] = pz;
    limb[i * 4] = rig[0];
    limb[i * 4 + 1] = rig[1];
    limb[i * 4 + 2] = rig[2];
  }
  g.setAttribute('aPivot', new THREE.BufferAttribute(pivot, 3));
  g.setAttribute('aLimb', new THREE.BufferAttribute(limb, 4));
  return g;
}

function patchMaterial(base: THREE.Material): THREE.Material {
  const mat = base.clone();
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 aPivot;
attribute vec4 aLimb;
attribute vec3 iGait;
varying float vSiren;
mat3 sdLimbRot() {
  float a = aLimb.x * iGait.y * sin(iGait.x);
  float c = cos(a), s = sin(a);
  mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
  float b = aLimb.y * iGait.x * 3.0;
  float cb = cos(b), sb = sin(b);
  mat3 ry = mat3(cb, 0.0, -sb, 0.0, 1.0, 0.0, sb, 0.0, cb);
  return ry * rx;
}`,
      )
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nmat3 sdR = sdLimbRot();\nobjectNormal = sdR * objectNormal;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed = sdR * (transformed - aPivot) + aPivot;\nvSiren = aLimb.z * iGait.z;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSiren;')
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.12, 0.08) * vSiren * 2.5;',
      );
  };
  mat.customProgramCacheKey = () => 'sd-guard-v1';
  return mat;
}

function buildConeGeometry(fovDeg: number): THREE.BufferGeometry {
  const seg = 14;
  const half = ((fovDeg / 2) * Math.PI) / 180;
  const pos: number[] = [];
  const col: number[] = [];
  for (let i = 0; i < seg; i++) {
    const a0 = -half + (2 * half * i) / seg;
    const a1 = -half + (2 * half * (i + 1)) / seg;
    // Pointing −Z (guard forward), counter-clockwise from above.
    pos.push(0, 0, 0, Math.sin(a1), 0, -Math.cos(a1), Math.sin(a0), 0, -Math.cos(a0));
    col.push(1, 1, 1, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

const CONE_COLORS: Record<string, THREE.Color> = {
  idle: new THREE.Color(0.32, 0.3, 0.18),
  suspicious: new THREE.Color(0.55, 0.45, 0.08),
  spotting: new THREE.Color(0.7, 0.45, 0.05),
  chase: new THREE.Color(0.75, 0.08, 0.05),
  search: new THREE.Color(0.5, 0.35, 0.08),
  return: new THREE.Color(0.25, 0.25, 0.2),
  distracted: new THREE.Color(0.2, 0.4, 0.55),
};

export class GuardVisuals {
  readonly group = new THREE.Group();
  private meshes = new Map<GuardKind, THREE.InstancedMesh>();
  private gaits = new Map<GuardKind, THREE.InstancedBufferAttribute>();
  private cones: THREE.InstancedMesh;
  private material: THREE.Material;
  private dummy = new THREE.Object3D();
  private time = 0;

  constructor(private system: GuardSystem, parts: Map<string, THREE.Mesh> | undefined, material: THREE.Material) {
    this.group.name = 'guards';
    this.material = patchMaterial(material);
    for (const kind of KINDS) {
      const count = system.guards.filter((g) => g.kind === kind).length;
      if (count === 0) continue;
      const geo = buildGuardGeometry(kind, parts);
      const gait = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
      gait.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('iGait', gait);
      const mesh = new THREE.InstancedMesh(geo, this.material, count);
      mesh.name = `guards_${kind}`;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false; // instances span the map; we cull per-instance by distance
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.meshes.set(kind, mesh);
      this.gaits.set(kind, gait);
      this.group.add(mesh);
    }
    const coneMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.cones = new THREE.InstancedMesh(buildConeGeometry(100), coneMat, Math.max(1, system.guards.length));
    this.cones.name = 'guard_cones';
    this.cones.frustumCulled = false;
    this.cones.renderOrder = 2;
    this.cones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cones.setColorAt(0, CONE_COLORS.idle!);
    this.group.add(this.cones);
  }

  update(dt: number, viewer: { x: number; z: number }, reduceFlashing: boolean, viewDist = 70): void {
    this.time += dt;
    const counts = new Map<GuardKind, number>();
    let coneN = 0;
    const d = this.dummy;
    for (const g of this.system.guards) {
      if (Math.hypot(g.x - viewer.x, g.z - viewer.z) > viewDist) continue;
      const mesh = this.meshes.get(g.kind);
      const gait = this.gaits.get(g.kind);
      if (!mesh || !gait) continue;
      const i = counts.get(g.kind) ?? 0;
      counts.set(g.kind, i + 1);
      const sp = Math.hypot(g.vx, g.vz);
      const lean = -Math.min(1, sp / 7) * (g.kind === 'drone' ? 0.35 : 0.14);
      const bob = g.kind === 'drone' ? Math.sin(this.time * 2.2 + g.postX) * 0.08 : Math.abs(Math.sin(g.gait)) * g.gaitAmp * 0.08;
      d.position.set(g.x, g.y + bob, g.z);
      d.rotation.set(lean, g.yaw, 0, 'YXZ');
      d.scale.setScalar(1);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      gait.setXYZ(i, g.gait, g.gaitAmp, this.sirenLevel(g, reduceFlashing));

      // Vision cone on the floor.
      const range = g.tier.vision * this.system.alertness;
      d.position.set(g.x, g.y + 0.06, g.z);
      d.rotation.set(0, g.yaw, 0);
      d.scale.set(range, 1, range);
      d.updateMatrix();
      this.cones.setMatrixAt(coneN, d.matrix);
      this.cones.setColorAt(coneN, CONE_COLORS[g.state] ?? CONE_COLORS.idle!);
      coneN++;
    }
    for (const [kind, mesh] of this.meshes) {
      const n = counts.get(kind) ?? 0;
      mesh.count = n;
      mesh.visible = n > 0;
      if (n > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        this.gaits.get(kind)!.needsUpdate = true;
      }
    }
    this.cones.count = coneN;
    this.cones.visible = coneN > 0;
    if (coneN > 0) {
      this.cones.instanceMatrix.needsUpdate = true;
      if (this.cones.instanceColor) this.cones.instanceColor.needsUpdate = true;
    }
  }

  private sirenLevel(g: Guard, reduceFlashing: boolean): number {
    if (g.state === 'chase') return reduceFlashing ? 1 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(this.time * Math.PI * 2 * 2));
    if (g.state === 'spotting') return 0.6;
    if (g.state === 'suspicious') return 0.3;
    return 0.08;
  }

  dispose(): void {
    for (const m of this.meshes.values()) m.geometry.dispose();
    this.cones.geometry.dispose();
    (this.cones.material as THREE.Material).dispose();
    this.material.dispose();
  }
}
