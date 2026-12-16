/**
 * V4 D2 — Parkour vault runtime.
 *
 * Builds each vault from `courseConfig` (blockout art until AG-4/AG-5 meshes
 * land): route pieces with orange "jumpable" edge trim, the shell walls/roof,
 * a void fog plane, checkpoint flags, the relic cage bars, timed laser gates
 * and a landmark on the roof. Owns the vault colliders (static + moving +
 * crumble) and the course rules:
 *
 *  - moving pieces carry the player; crumble tiles drop after a short delay;
 *  - standing on a checkpoint piece sets the respawn point;
 *  - falling below the void or touching a live laser = fail → the caller
 *    teleports the player to the checkpoint (and returns a cage relic);
 *  - inside a vault the walls fade and the roof hides so the camera can see.
 *
 * Draw calls per vault: ~8 (merged statics, instanced movers/crumbles/flags/lasers).
 */
import * as THREE from 'three';
import { BEAM_COLOR, laserBatch } from '../../world/LaserVisuals';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AABB } from '../../core/Physics';
import type { CourseDef, CoursePiece } from '../../data/courseConfig';
import { shellBoxes } from '../../data/layoutV4';
import type { CourseRules } from '../../entities/PlayerController';
import { COURSE_AIR_SPEED_CAP, PLAYER_RADIUS } from './JumpMetrics';

export type VaultFailReason = 'fall' | 'laser';

export interface VaultPlayerView {
  position: THREE.Vector3;
  group: THREE.Object3D;
  isGrounded(): boolean;
  isRespawning(): boolean;
}

export interface VaultEvents {
  onCheckpoint?: (course: CourseDef, piece: CoursePiece, index: number) => void;
  onFail?: (course: CourseDef, reason: VaultFailReason, checkpoint: CoursePiece) => void;
  onEnter?: (course: CourseDef) => void;
  onExit?: (course: CourseDef) => void;
}

const COL = {
  slab: 0x258c95,
  top: 0xfff6dc,
  trim: 0xff8a1f,
  ledgeLip: 0xffd23f,
  start: 0x2dd4bf,
  cage: 0xf5c542,
  exit: 0x4ade80,
  beam: 0xc5633c,
  wall: 0x2b3245,
  wallTrim: 0x46c6ff,
  moving: 0x5b8cff,
  crumble: 0xa1673f,
  flagOff: 0x9aa4b8,
  flagOn: 0x22c55e,
};

/** Match the sandstone bank, steel hall and violet citadel. */
interface VaultTheme {
  wall: number;
  plinth: number;
  pilaster: number;
  window: number;
  trim: number;
  cornice: number;
  roof: number;
  band?: number;
}
const THEMES: Record<1 | 2 | 3, VaultTheme> = {
  1: { wall: 0xf7ddab, plinth: 0xc69250, pilaster: 0xfffaeb, window: 0x0c9767, trim: 0xffb529, cornice: 0xffc54d, roof: 0xd2a56e },
  2: { wall: 0x82ccce, plinth: 0x287486, pilaster: 0xf3ffff, window: 0x076f89, trim: 0xffa444, cornice: 0x22abb8, roof: 0x439aa1, band: 0xffb61c },
  3: { wall: 0xb69af3, plinth: 0x704cb5, pilaster: 0xffdbfe, window: 0x62319a, trim: 0xffcf46, cornice: 0xffc531, roof: 0x9462da },
};

interface Mover {
  piece: CoursePiece;
  col: AABB;
  index: number;
  x: number;
  y: number;
  z: number;
}

interface Crumbler {
  piece: CoursePiece;
  col: AABB;
  index: number;
  state: 'idle' | 'shaking' | 'fallen';
  timer: number;
  dropY: number;
}

interface Laser {
  course: CourseDef;
  box: AABB;
  index: number;
  on: boolean;
  def: CourseDef['hazards'][number];
}

interface VaultState {
  course: CourseDef;
  group: THREE.Group;
  wallMat: THREE.MeshStandardMaterial;
  cutaway: THREE.Vector4;
  roof: THREE.Mesh;
  /** Interior meshes (pieces, void): hidden when the camera is far (walls + roof cover them). */
  interior: THREE.Object3D[];
  checkpoint: number;
  movers: Mover[];
  crumbles: Crumbler[];
  flagIndexByPiece: Map<number, number>;
  reached: Set<number>;
  fallsSinceCheckpoint: number;
  /** V4 D3: laser clock (runs faster on alarm). */
  laserTime: number;
  laserSpeed: number;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();

function coloredBox(w: number, h: number, d: number, color: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.translate(x, y, z);
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  _c.setHex(color);
  for (let i = 0; i < n; i++) {
    c[i * 3] = _c.r;
    c[i * 3 + 1] = _c.g;
    c[i * 3 + 2] = _c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  return g;
}

/** Slab + light top + orange edge trim, centred at the origin with its top at y = 0. */
function pieceGeometry(p: CoursePiece): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const body = p.kind === 'beam' ? COL.beam : p.kind === 'moving' ? COL.moving : p.kind === 'crumble' ? COL.crumble : COL.slab;
  parts.push(coloredBox(p.w, p.h, p.d, body, 0, -p.h / 2, 0));
  const topCol = p.kind === 'start' ? COL.start : p.kind === 'cage' ? COL.cage : p.kind === 'exit' ? COL.exit : p.kind === 'crumble' ? 0xc9905f : COL.top;
  const t = Math.min(0.14, Math.min(p.w, p.d) * 0.2);
  parts.push(coloredBox(Math.max(0.05, p.w - 2 * t), 0.04, Math.max(0.05, p.d - 2 * t), topCol, 0, 0.02, 0));
  const trim = p.kind === 'ledge' ? COL.ledgeLip : COL.trim;
  parts.push(coloredBox(p.w, 0.06, t, trim, 0, 0.03, -p.d / 2 + t / 2));
  parts.push(coloredBox(p.w, 0.06, t, trim, 0, 0.03, p.d / 2 - t / 2));
  parts.push(coloredBox(t, 0.06, p.d - 2 * t, trim, -p.w / 2 + t / 2, 0.03, 0));
  parts.push(coloredBox(t, 0.06, p.d - 2 * t, trim, p.w / 2 - t / 2, 0.03, 0));
  // Steel inlays and corner rivets are batched with the platform.
  if (p.w > 1.45 && p.d > 1.45) {
    for (const x of [-1,1]) for (const z of [-1,1]) {
      parts.push(coloredBox(.135,.025,.135,0x83614f,x*(p.w/2-.32),.048,z*(p.d/2-.32)));
    }
    for (let x=-p.w/2+1.15;x<p.w/2-.65;x+=1.15)
      parts.push(coloredBox(.023,.012,p.d-.35,0xd4c0a0,x,.039,0));
  }
  const g = mergeGeometries(parts, false)!;
  parts.forEach((x) => x.dispose());
  return g;
}

function pieceAABB(p: CoursePiece, x = p.x, y = p.y, z = p.z): AABB {
  return { minX: x - p.w / 2, maxX: x + p.w / 2, minY: y - p.h, maxY: y, minZ: z - p.d / 2, maxZ: z + p.d / 2, enabled: true };
}

function moveOffset(p: CoursePiece, time: number): number {
  if (!p.move) return 0;
  return p.move.dist * (0.5 - 0.5 * Math.cos((2 * Math.PI * time) / p.move.period));
}

export class VaultRuntime {
  readonly group = new THREE.Group();
  /** Static + dynamic vault colliders (dynamic ones are mutated in place). */
  readonly colliders: AABB[] = [];
  readonly shells = new Map<AABB,string>();
  private vaults: VaultState[] = [];
  private lasers: Laser[] = [];
  private laserMesh: THREE.InstancedMesh | null = null;
  private flagMesh: THREE.InstancedMesh | null = null;
  private moverMesh: (THREE.InstancedMesh | null)[] = [];
  private crumbleMesh: (THREE.InstancedMesh | null)[] = [];
  private time = 0;
  private elapsed = 0;
  private running = false;
  private startPosition = new THREE.Vector3();
  private armed = false;
  private landingIndex = 0;
  private landing = new THREE.Mesh(new THREE.RingGeometry(.34,.46,20),
    new THREE.MeshBasicMaterial({color:0x06f6cd,side:THREE.DoubleSide}));
  get runTime() { return this.elapsed; }
  get assisted() { return (this.inside?.fallsSinceCheckpoint ?? 0) >= 3; }
  finishTrial(id:string) {
    const v = this.inside;
    if (!this.running || !v || v.course.id !== id) return 0;
    this.running = false;
    return this.elapsed;
  }
  private overviewZone: number | null = null;

  setOverview(zone: number | null): void {
    this.overviewZone = zone;
    this.group.visible = zone !== 0;
  }
  private inside: VaultState | null = null;
  private onBeam = false;

  constructor(readonly courses: readonly CourseDef[], private events: VaultEvents = {}) {
    this.group.name = 'v4_vaults_root';
    this.landing.rotation.x = -Math.PI/2;
    this.landing.visible = false;
    this.group.add(this.landing);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 });
    const flagCount = courses.reduce((n, c) => n + c.pieces.filter((p) => p.checkpoint).length, 0);
    const flagGeo = mergeGeometries([coloredBox(0.08, 2.0, 0.08, 0xffffff, 0, 1.0, 0), coloredBox(0.7, 0.42, 0.05, 0xffffff, 0.37, 1.75, 0)], false)!;
    this.flagMesh = new THREE.InstancedMesh(flagGeo, new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: 0x111111 }), Math.max(1, flagCount));
    this.flagMesh.name = 'v4_course_flags';
    let flagI = 0;

    const laserCount = courses.reduce((n, c) => n + c.hazards.length, 0);
    this.laserMesh = laserBatch('v4_course_lasers', laserCount);
    let laserI = 0;

    for (const course of courses) {
      const g = new THREE.Group();
      g.name = `v4_course_${course.id}`;
      const statics: THREE.BufferGeometry[] = [];
      const movers: Mover[] = [];
      const crumbles: Crumbler[] = [];
      const flagIndexByPiece = new Map<number, number>();
      course.pieces.forEach((p, i) => {
        const col = pieceAABB(p);
        this.colliders.push(col);
        if (p.kind === 'moving') movers.push({ piece: p, col, index: movers.length, x: p.x, y: p.y, z: p.z });
        else if (p.kind === 'crumble') crumbles.push({ piece: p, col, index: crumbles.length, state: 'idle', timer: 0, dropY: 0 });
        else {
          const geo = pieceGeometry(p);
          const next = course.pieces[course.pieces.indexOf(p)+1];
          if (next && Math.min(p.w,p.d)>1.6 && p.kind!=='cage') {
            const yaw = Math.atan2(next.x-p.x,next.z-p.z);
            // Painted chevrons point in the local direction of the next jump.
            for(const side of [-1,1]) {
              const stripe=coloredBox(.15,.018,.62,0x155f68,0,0,0);
              stripe.rotateY(-side*.84).translate(side*.211,.062,.38).rotateY(yaw);
              stripe.translate(p.x,p.y,p.z);
              statics.push(stripe);
            }
          }
          geo.translate(p.x, p.y, p.z);
          statics.push(geo);
        }
        if (p.checkpoint && this.flagMesh) {
          flagIndexByPiece.set(i, flagI);
          _m.makeTranslation(p.x - p.w / 2 + 0.3, p.y, p.z - p.d / 2 + 0.3);
          this.flagMesh.setMatrixAt(flagI, _m);
          this.flagMesh.setColorAt(flagI, _c.setHex(COL.flagOff));
          flagI++;
        }
      });
      // Cage bars on the cage piece.
      const cage = course.pieces.find((p) => p.kind === 'cage');
      if (cage) {
        const r = 0.85;
        const hgt = 1.9;
        for (const [dx, dz] of [[-r, -r], [r, -r], [-r, r], [r, r]] as const) statics.push(coloredBox(0.12, hgt, 0.12, COL.cage, cage.x + dx, cage.y + hgt / 2, cage.z + dz));
        statics.push(coloredBox(2 * r + 0.12, 0.12, 2 * r + 0.12, COL.cage, cage.x, cage.y + hgt, cage.z));
        statics.push(coloredBox(2 * r + 0.3, 0.1, 2 * r + 0.3, 0x8a6a1f, cage.x, cage.y + 0.05, cage.z));
      }
      const staticGeo = mergeGeometries(statics, false)!;
      statics.forEach((x) => x.dispose());
      const staticMesh = new THREE.Mesh(staticGeo, mat);
      staticMesh.name = `v4_course_${course.id}_static`;
      staticMesh.castShadow = true;
      staticMesh.receiveShadow = true;
      g.add(staticMesh);

      // Shell walls (fade when the camera is inside) + roof (hidden inside).
      const walls: THREE.BufferGeometry[] = [];
      const boxes = shellBoxes(course);
      const roofBox = boxes[boxes.length - 1]!;
      const th = THEMES[course.zone];
      for (const b of boxes) {
        const collider = { ...b, enabled: true };
        this.colliders.push(collider);
        this.shells.set(collider,course.id);
        if (b === roofBox) continue;
        walls.push(...facadeGeometry(b, course, th));
      }
      walls.push(...openingFrames(course, th));
      const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, transparent: true, opacity: 1 });
      // Only remove the facade between the lens and runner. The far wall
      // stays opaque to give the player a stable reference for jumps.
      const cutaway = new THREE.Vector4();
      wallMat.onBeforeCompile = shader => {
        shader.uniforms.cutaway = {value:cutaway};
        shader.fragmentShader='uniform vec4 cutaway;\n'+shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>', `
          #include <clipping_planes_fragment>
          if (cutaway.w > 0.5) {
            float depth = -(viewMatrix * vec4(cutaway.xyz, 1.0)).z;
            if (vViewPosition.z < depth - 0.18) discard;
          }`
        );
      };
      const wallMesh = new THREE.Mesh(mergeGeometries(walls, false)!, wallMat);
      walls.forEach((x) => x.dispose());
      wallMesh.name = `v4_course_${course.id}_shell`;
      wallMesh.receiveShadow = true;
      g.add(wallMesh);
      // Roof carries a copy of the landmark so a far vault is 2 draw calls (walls + roof).
      const rcx = (roofBox.minX + roofBox.maxX) / 2;
      const rcz = (roofBox.minZ + roofBox.maxZ) / 2;
      const rw = roofBox.maxX - roofBox.minX;
      const rd = roofBox.maxZ - roofBox.minZ;
      const roofParts = [
        coloredBox(rw, roofBox.maxY - roofBox.minY, rd, th.roof, rcx, (roofBox.minY + roofBox.maxY) / 2, rcz),
        // Coloured parapet rim + rooftop skylight strip (reads well from the high camera).
        coloredBox(rw + 0.2, 0.5, 0.4, th.trim, rcx, roofBox.maxY + 0.25, roofBox.minZ),
        coloredBox(rw + 0.2, 0.5, 0.4, th.trim, rcx, roofBox.maxY + 0.25, roofBox.maxZ),
        coloredBox(0.4, 0.5, rd, th.trim, roofBox.minX, roofBox.maxY + 0.25, rcz),
        coloredBox(0.4, 0.5, rd, th.trim, roofBox.maxX, roofBox.maxY + 0.25, rcz),
        coloredBox(rw * 0.6, 0.12, Math.min(2.4, rd * 0.25), th.window, rcx, roofBox.maxY + 0.06, rcz),
        ...landmarkGeometry(course),
      ];
      const roof = new THREE.Mesh(mergeGeometries(roofParts, false)!, mat);
      roofParts.forEach((x) => x.dispose());
      roof.name = `v4_course_${course.id}_roof`;
      g.add(roof);

      // Void fog plane.
      const s = course.shell;
      const voidMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(s.maxX - s.minX, s.maxZ - s.minZ).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: [0, 0xce6239, 0x1b737f, 0x783d97][course.zone]!, transparent: true, opacity: 0.86, depthWrite: false })
      );
      voidMesh.position.set((s.minX + s.maxX) / 2, s.voidY + 0.5, (s.minZ + s.maxZ) / 2);
      voidMesh.name = `v4_course_${course.id}_void`;
      g.add(voidMesh);

      for (const h of course.hazards) {
        const box: AABB = h.axis === 'z'
          ? { minX: h.x - 0.06, maxX: h.x + 0.06, minY: h.y - 0.06, maxY: h.y + 0.06, minZ: h.z - h.len / 2, maxZ: h.z + h.len / 2 }
          : { minX: h.x - h.len / 2, maxX: h.x + h.len / 2, minY: h.y - 0.06, maxY: h.y + 0.06, minZ: h.z - 0.06, maxZ: h.z + 0.06 };
        this.lasers.push({ course, box, index: laserI++, on: false, def: h });
      }

      this.group.add(g);
      this.vaults.push({ course, group: g, wallMat, cutaway, roof, interior: [staticMesh, voidMesh], checkpoint: 0, movers, crumbles, flagIndexByPiece, reached: new Set([0]), fallsSinceCheckpoint: 0, laserTime: 0, laserSpeed: 1 });
      this.moverMesh.push(movers.length ? this.instanced(movers.map((m) => m.piece), `v4_course_${course.id}_movers`, mat) : null);
      this.crumbleMesh.push(crumbles.length ? this.instanced(crumbles.map((c) => c.piece), `v4_course_${course.id}_crumbles`, mat) : null);
    }
    this.group.add(this.flagMesh, this.laserMesh);
    this.flagMesh.instanceMatrix.needsUpdate = true;
    if (this.flagMesh.instanceColor) this.flagMesh.instanceColor.needsUpdate = true;
  }

  /** One InstancedMesh per vault for pieces that share a size class (geometry of the first, scaled per instance). */
  private instanced(pieces: CoursePiece[], name: string, mat: THREE.Material): THREE.InstancedMesh {
    const base = pieces[0]!;
    const mesh = new THREE.InstancedMesh(pieceGeometry({ ...base, w: 1, d: 1, h: 1 }), mat, pieces.length);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.userData.pieces = pieces;
    this.group.add(mesh);
    pieces.forEach((p, i) => {
      _m.compose(_p.set(p.x, p.y, p.z), _q.identity(), _s.set(p.w, p.h, p.d));
      mesh.setMatrixAt(i, _m);
    });
    return mesh;
  }

  /** V4 D3: laser gate speed multiplier for a vault (1 = normal, 1.25 on alarm). */
  setLaserSpeed(courseId: string, k: number): void {
    const v = this.vaults.find((x) => x.course.id === courseId);
    if (v) v.laserSpeed = k;
  }

  // ---------------------------------------------------------------- queries

  /** The vault whose shell contains this point (XZ), or null. */
  vaultAt(x: number, y: number, z: number): CourseDef | null {
    for (const v of this.vaults) {
      const s = v.course.shell;
      if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ && y > s.voidY - 6 && y < s.top) return v.course;
    }
    return null;
  }

  /** Course rules for the player's current position (null outside vaults). */
  courseRules(): CourseRules | null {
    if (!this.inside) return null;
    return { airCap: COURSE_AIR_SPEED_CAP, groundMult: this.onBeam ? 0.7 : 1, assist:this.assisted };
  }

  currentCourse(): CourseDef | null {
    return this.inside?.course ?? null;
  }

  checkpointPiece(courseId: string): CoursePiece | null {
    const v = this.vaults.find((x) => x.course.id === courseId);
    return v ? v.course.pieces[v.checkpoint]! : null;
  }

  fallsSinceCheckpoint(courseId: string): number {
    return this.vaults.find((x) => x.course.id === courseId)?.fallsSinceCheckpoint ?? 0;
  }

  /** Where each cage relic sits (for LootSpawner vault slots). */
  cageSlots(): { courseId: string; zone: 1 | 2 | 3; x: number; y: number; z: number; rarities: readonly string[] }[] {
    return this.courses.flatMap((c) => {
      const p = c.pieces.find((q) => q.kind === 'cage');
      return p ? [{ courseId: c.id, zone: c.zone, x: p.x, y: p.y + 0.85, z: p.z, rarities: c.cageRarities }] : [];
    });
  }

  /** Respawn point on top of the current checkpoint piece (centre). */
  respawnPoint(courseId: string): THREE.Vector3 | null {
    const p = this.checkpointPiece(courseId);
    return p ? new THREE.Vector3(p.x, p.y + 0.05, p.z) : null;
  }

  // ---------------------------------------------------------------- frame

  update(dt: number, player: VaultPlayerView, cameraPos: THREE.Vector3): void {
    this.time += dt;
    const pp = player.position;

    // Which vault is the player in?
    let now: VaultState | null = null;
    for (const v of this.vaults) {
      const s = v.course.shell;
      if (pp.x >= s.minX && pp.x <= s.maxX && pp.z >= s.minZ && pp.z <= s.maxZ && pp.y > s.voidY - 8 && pp.y < s.top) now = v;
    }
    if (now !== this.inside) {
      if (this.inside) this.events.onExit?.(this.inside.course);
      if (now) {
        // Fresh run when entering from outside.
        now.checkpoint = 0;
        now.fallsSinceCheckpoint = 0;
        now.reached = new Set([0]);
        this.refreshFlags(now);
        this.events.onEnter?.(now.course);
      }
      this.inside = now;
      this.landingIndex = this.elapsed = 0;
      this.armed = false;
      this.running = false;
    }

    this.landing.visible = false;
    if (this.armed && this.startPosition.distanceToSquared(pp) > .09) {
      this.armed = false;
      this.running = true;
    }
    if (this.running) this.elapsed += dt;

    // Movers (carry the player when standing on top).
    this.vaults.forEach((v, vi) => {
      const mesh = this.moverMesh[vi];
      for (const m of v.movers) {
        const off = moveOffset(m.piece, this.time);
        const nx = m.piece.x + (m.piece.move!.axis === 'x' ? off : 0);
        const ny = m.piece.y + (m.piece.move!.axis === 'y' ? off : 0);
        const nz = m.piece.z + (m.piece.move!.axis === 'z' ? off : 0);
        const dx = nx - m.x;
        const dy = ny - m.y;
        const dz = nz - m.z;
        if (this.standingOn(player, m.col)) {
          pp.x += dx;
          pp.y += dy;
          pp.z += dz;
          player.group.position.x += dx;
          player.group.position.y += dy;
          player.group.position.z += dz;
        }
        m.x = nx;
        m.y = ny;
        m.z = nz;
        Object.assign(m.col, pieceAABB(m.piece, nx, ny, nz));
        if (mesh) {
          _m.compose(_p.set(nx, ny, nz), _q.identity(), _s.set(m.piece.w, m.piece.h, m.piece.d));
          mesh.setMatrixAt(m.index, _m);
        }
      }
      if (mesh) mesh.instanceMatrix.needsUpdate = true;

      // Crumbles.
      const cm = this.crumbleMesh[vi];
      for (const c of v.crumbles) {
        if (c.state === 'idle' && this.standingOn(player, c.col)) {
          c.state = 'shaking';
          c.timer = (c.piece.crumbleSec ?? 0.8) + (v.fallsSinceCheckpoint >= 3 ? .55 : 0);
        } else if (c.state === 'shaking') {
          c.timer -= dt;
          if (c.timer <= 0) {
            c.state = 'fallen';
            c.timer = 3.5;
            c.col.enabled = false;
            c.dropY = 0;
          }
        } else if (c.state === 'fallen') {
          c.timer -= dt;
          c.dropY += dt * 9;
          if (c.timer <= 0) {
            c.state = 'idle';
            c.col.enabled = true;
            c.dropY = 0;
          }
        }
        if (cm) {
          const shake = c.state === 'shaking' ? Math.sin(this.time * 70) * 0.05 : 0;
          const hidden = c.state === 'fallen' && c.dropY > 6;
          _m.compose(_p.set(c.piece.x + shake, c.piece.y - (c.state === 'fallen' ? c.dropY : 0), c.piece.z), _q.identity(), _s.set(hidden ? 0.001 : c.piece.w, c.piece.h, c.piece.d));
          cm.setMatrixAt(c.index, _m);
        }
      }
      if (cm) cm.instanceMatrix.needsUpdate = true;
    });

    // Lasers (per-vault clock: security alarm speeds them up).
    for (const v of this.vaults) v.laserTime += dt * v.laserSpeed * (v.fallsSinceCheckpoint >= 3 ? .72 : 1);
    if (this.laserMesh) {
      for (const L of this.lasers) {
        const cyc = L.def.onSec + L.def.offSec;
        const lt = this.vaults.find((v) => v.course === L.course)?.laserTime ?? this.time;
        const t = (lt + L.def.phase) % cyc;
        L.on = t < L.def.onSec;
        const b = L.box;
        const warning = !L.on && cyc - t < 0.38;
        const width = L.on ? 0.27 : warning ? 0.12 : 0.045;
        this.laserMesh.setColorAt(L.index, _c.setHex(L.on ? BEAM_COLOR.grid : warning ? BEAM_COLOR.warmup : BEAM_COLOR.off));
        _s.set(L.def.axis === 'x' ? b.maxX - b.minX : width, width, L.def.axis === 'z' ? b.maxZ - b.minZ : width);
        if (this.overviewZone !== null && this.overviewZone !== L.course.zone) _s.setScalar(0);
        _m.compose(_p.set(L.def.x, L.def.y, L.def.z), _q.identity(), _s);
        this.laserMesh.setMatrixAt(L.index, _m);
      }
      this.laserMesh.instanceMatrix.needsUpdate = true;
      if (this.laserMesh.instanceColor) this.laserMesh.instanceColor.needsUpdate = true;
    }

    // Camera cutaway: fade walls and hide the roof while the camera or player is inside.
    for (const v of this.vaults) {
      const s = v.course.shell;
      const camIn = cameraPos.x > s.minX - 2 && cameraPos.x < s.maxX + 2 && cameraPos.z > s.minZ - 2 && cameraPos.z < s.maxZ + 2;
      const overview = this.overviewZone !== null;
      const selected = !overview || this.overviewZone === v.course.zone;
      v.group.visible = selected;
      const near = overview || camIn || v === this.inside;
      const cut = !overview && (v === this.inside || camIn);
      v.cutaway.set(pp.x,pp.y+1.12,pp.z,cut ? 1 : 0);
      v.wallMat.opacity = overview ? .12 : 1;
      v.wallMat.depthWrite = !overview;
      v.roof.visible = !near;
      // Interior only matters within sight of the door / cutaway.
      const m = 25;
      const show = selected && (near || (cameraPos.x > s.minX - m && cameraPos.x < s.maxX + m && cameraPos.z > s.minZ - m && cameraPos.z < s.maxZ + m));
      for (const o of v.interior) o.visible = show;
      const vi = this.vaults.indexOf(v);
      const mm = this.moverMesh[vi];
      const cm = this.crumbleMesh[vi];
      if (mm) mm.visible = show;
      if (cm) cm.visible = show;
    }

    // Course logic for the vault the player is in.
    const v = this.inside;
    this.onBeam = false;
    if (!v || player.isRespawning()) return;
    v.course.pieces.forEach((p, i) => {
      const col = p.kind === 'moving' ? v.movers.find((m) => m.piece === p)?.col : p.kind === 'crumble' ? v.crumbles.find((c) => c.piece === p)?.col : undefined;
      const box = col ?? pieceAABB(p);
      if (!this.standingOn(player, box)) return;
      if (i === 0 && !this.armed && this.elapsed === 0) {
        this.startPosition.copy(pp);
        this.armed = true;
      }
      this.landingIndex = i;
      if (p.kind === 'beam') this.onBeam = true;
      if (p.checkpoint && i > v.checkpoint) {
        v.checkpoint = i;
        v.fallsSinceCheckpoint = 0;
        v.reached.add(i);
        this.refreshFlags(v);
        this.events.onCheckpoint?.(v.course, p, i);
      }
    });
    const next = v.course.pieces[this.landingIndex+1];
    if (next && this.overviewZone === null && next.kind !== 'exit') {
      const mover = v.movers.find(m => m.piece === next);
      const crumble = v.crumbles.find(c => c.piece === next);
      this.landing.visible = crumble?.state !== 'fallen';
      this.landing.position.set(mover?.x ?? next.x,(mover?.y ?? next.y)+.055,mover?.z ?? next.z);
      this.landing.scale.setScalar(Math.min(1,next.w,next.d));
      this.landing.material.color.setHex(next.kind === 'crumble' ? 0xff702e : next.kind === 'ledge' ? 0xffcf26 : 0x06f6cd);
    }
    if (pp.y < v.course.shell.voidY) {
      this.fail(v, 'fall');
      return;
    }
    for (const L of this.lasers) {
      if (!L.on || L.course !== v.course) continue;
      const b = L.box;
      const r = PLAYER_RADIUS;
      if (pp.x + r > b.minX && pp.x - r < b.maxX && pp.z + r > b.minZ && pp.z - r < b.maxZ && pp.y < b.maxY && pp.y + 1.7 > b.minY) {
        this.fail(v, 'laser');
        return;
      }
    }
  }

  private fail(v: VaultState, reason: VaultFailReason): void {
    this.landingIndex = v.checkpoint;
    v.fallsSinceCheckpoint++;
    this.events.onFail?.(v.course, reason, v.course.pieces[v.checkpoint]!);
  }

  private standingOn(player: VaultPlayerView, b: AABB): boolean {
    if (b.enabled === false) return false;
    const p = player.position;
    const r = PLAYER_RADIUS * 0.6;
    return p.y >= b.maxY - 0.2 && p.y <= b.maxY + 0.3 && p.x >= b.minX - r && p.x <= b.maxX + r && p.z >= b.minZ - r && p.z <= b.maxZ + r && player.isGrounded();
  }

  private refreshFlags(v: VaultState): void {
    if (!this.flagMesh) return;
    for (const [pieceI, flagI] of v.flagIndexByPiece) this.flagMesh.setColorAt(flagI, _c.setHex(v.reached.has(pieceI) && pieceI !== 0 ? COL.flagOn : COL.flagOff));
    if (this.flagMesh.instanceColor) this.flagMesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    this.landing.material.dispose();
    this.group.clear();
  }
}

/** Outward unit normal of a wall box (relative to the shell centre). */
function outwardOf(b: { minX: number; maxX: number; minZ: number; maxZ: number }, c: CourseDef): { x: number; z: number; alongX: boolean } {
  const alongX = b.maxX - b.minX > b.maxZ - b.minZ;
  const cx = (c.shell.minX + c.shell.maxX) / 2;
  const cz = (c.shell.minZ + c.shell.maxZ) / 2;
  if (alongX) return { x: 0, z: (b.minZ + b.maxZ) / 2 < cz ? -1 : 1, alongX };
  return { x: (b.minX + b.maxX) / 2 < cx ? -1 : 1, z: 0, alongX };
}

/** Wall slab + exterior detailing: plinth, pilasters, window row, hazard band, cornice. */
function facadeGeometry(b: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number }, c: CourseDef, th: VaultTheme): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  const d = b.maxZ - b.minZ;
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  out.push(coloredBox(w, h, d, th.wall, cx, cy, cz));
  const n = outwardOf(b, c);
  const len = n.alongX ? w : d;
  const thick = n.alongX ? d : w;
  // Box placed on the outer face: (along, y, size along, height, proud).
  const onFace = (a: number, y: number, sa: number, sh: number, proud: number, col: number) => {
    const off = thick / 2 + proud / 2;
    if (n.alongX) out.push(coloredBox(sa, sh, proud, col, a, y, cz + n.z * off));
    else out.push(coloredBox(proud, sh, sa, col, cx + n.x * off, y, a));
  };
  // Horizontal courses of masonry wrap the inside face too.
  for (let y=Math.max(b.minY + 1,1.1); y<b.maxY-.4; y+=1.6) {
    out.push(coloredBox(w+.012,.048,d+.012,th.plinth,cx,y,cz));
    if (y<2) out.push(coloredBox(w+.025,.14,d+.025,th.trim,cx,y+.15,cz));
  }
  const a0 = n.alongX ? b.minX : b.minZ;
  const centreA = n.alongX ? cx : cz;
  const top = b.maxY;
  // Cornice cap along the top (all segments, including lintels).
  onFace(centreA, top - 0.25, len + 0.1, 0.5, 0.18, th.cornice);
  if (h < 3 || len < 1.2) return out;
  const ground = Math.max(b.minY, 0);
  onFace(centreA, ground + 0.45, len, 0.9, 0.14, th.plinth);
  if (th.band) onFace(centreA, ground + 1.05, len, 0.22, 0.1, th.band);
  // Pilasters every ~6 m, windows between them.
  const bays = Math.max(1, Math.round(len / 6));
  const bay = len / bays;
  for (let i = 0; i <= bays; i++) onFace(a0 + i * bay, (ground + top) / 2, 0.55, top - ground - 0.5, 0.22, th.pilaster);
  const winY = Math.min(top - 1.6, ground + 4.2);
  if (winY > ground + 2.4) for (let i = 0; i < bays; i++) onFace(a0 + (i + 0.5) * bay, winY, Math.min(3.2, bay - 1.4), 1.4, 0.08, th.window);
  return out;
}

/** Bright frames around the door (teal = way in) and the exit (green), plus an emblem over the door. */
function openingFrames(c: CourseDef, th: VaultTheme): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const s = c.shell;
  for (const [o, col] of [[c.door, COL.start], [c.exit, COL.exit]] as const) {
    const fixed = o.side === 'n' ? s.minZ - 0.6 : o.side === 's' ? s.maxZ + 0.6 : o.side === 'w' ? s.minX - 0.6 : s.maxX + 0.6;
    const alongX = o.side === 'n' || o.side === 's';
    const post = (a: number) => (alongX ? coloredBox(0.35, o.height + 0.35, 0.3, col, a, o.bottom + (o.height + 0.35) / 2, fixed) : coloredBox(0.3, o.height + 0.35, 0.35, col, fixed, o.bottom + (o.height + 0.35) / 2, a));
    out.push(post(o.center - o.width / 2 - 0.17), post(o.center + o.width / 2 + 0.17));
    out.push(alongX ? coloredBox(o.width + 0.7, 0.35, 0.3, col, o.center, o.bottom + o.height + 0.17, fixed) : coloredBox(0.3, 0.35, o.width + 0.7, col, fixed, o.bottom + o.height + 0.17, o.center));
    if (o === c.door) {
      // Diamond emblem in the zone trim colour above the entrance.
      const ey = o.bottom + o.height + 1.3;
      const em = new THREE.OctahedronGeometry(0.7, 0);
      em.scale(1, 1.25, alongX ? 0.35 : 1);
      if (!alongX) em.scale(0.35, 1, 1 / 0.35);
      em.translate(alongX ? o.center : fixed, ey, alongX ? fixed : o.center);
      const n = em.getAttribute('position').count;
      const cc = new Float32Array(n * 3);
      _c.setHex(th.trim);
      for (let i = 0; i < n; i++) cc.set([_c.r, _c.g, _c.b], i * 3);
      em.setAttribute('color', new THREE.BufferAttribute(cc, 3));
      em.deleteAttribute('uv');
      out.push(em);
    }
  }
  return out;
}

/** Blockout landmark geometry by kind (AG-4 swaps in the real model). */
function landmarkGeometry(c: CourseDef): THREE.BufferGeometry[] {
  const L = c.landmark;
  const base = c.shell.top;
  const out: THREE.BufferGeometry[] = [];
  if (L.kind === 'clock_tower') {
    out.push(coloredBox(3.2, L.height - base, 3.2, 0x8b5a3c, L.x, base + (L.height - base) / 2, L.z));
    out.push(coloredBox(3.6, 3.6, 3.6, 0xf3e3c3, L.x, L.height - 3, L.z));
    out.push(coloredBox(2.2, 2.2, 0.2, 0xffffff, L.x, L.height - 3, L.z + 1.85));
    out.push(coloredBox(2.4, 2.0, 2.4, 0xff8a1f, L.x, L.height + 0.2, L.z));
  } else if (L.kind === 'crane_mast') {
    out.push(coloredBox(1.2, L.height - base, 1.2, 0xf5c542, L.x, base + (L.height - base) / 2, L.z));
    out.push(coloredBox(14, 0.8, 0.8, 0xf5c542, L.x - 5, L.height - 1, L.z));
    out.push(coloredBox(0.15, 6, 0.15, 0x333333, L.x - 10, L.height - 4.4, L.z));
    out.push(coloredBox(1.6, 1.0, 1.6, 0x2dd4bf, L.x - 10, L.height - 7.6, L.z));
  } else {
    for (let i = 0; i < 4; i++) {
      const w = 3 - i * 0.6;
      const h = (L.height - base) / 4;
      out.push(coloredBox(w, h, w, i % 2 ? 0x3b2a6b : 0x5b3fa8, L.x, base + h * (i + 0.5), L.z));
    }
    out.push(coloredBox(1.4, 1.4, 1.4, 0xf0abfc, L.x, L.height + 0.7, L.z));
  }
  return out;
}
