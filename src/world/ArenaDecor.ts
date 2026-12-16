import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameStore } from '../state/GameStore';
import type { ZoneId } from './LevelLoader';

interface SignSpec {
  title: string;
  subtitle: string;
  bg: string;
  accent: string;
  pos: [number, number, number];
  size: [number, number];
  rotY: number;
}

const SIGN_SPECS: readonly SignSpec[] = [
  {
    title: 'GOLD BANK',
    subtitle: 'EASY',
    bg: '#df8d16',
    accent: '#ffffff',
    pos: [-59.82, 6.05, 20.0],
    size: [5.0, 1.05],
    rotY: Math.PI * 0.5,
  },
  {
    title: 'LASER HALL',
    subtitle: 'MEDIUM',
    bg: '#148fce',
    accent: '#ffe6ee',
    pos: [-78.0, 6.25, -15.8],
    size: [5.8, 1.05],
    rotY: 0,
  },
  {
    title: 'DEEP VAULT',
    subtitle: 'EXPERT',
    bg: '#8d43da',
    accent: '#fbf4ff',
    pos: [0, 6.65, -29.8],
    size: [6.4, 1.08],
    rotY: 0,
  },
  {
    title: 'YOUR BASE',
    subtitle: 'HOME PLAZA',
    bg: '#5bd16a',
    accent: '#ffffff',
    pos: [0, 2.55, 42.8],
    size: [4.2, 0.9],
    rotY: 0,
  },
];

function createSignAtlasTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 768;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(3, 3);

  SIGN_SPECS.forEach((spec, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = col * 256;
    const y = row * 128;

    ctx.fillStyle = spec.bg;
    ctx.fillRect(x, y, 256, 128);

    ctx.strokeStyle = '#1d2433';
    ctx.lineWidth = 8;
    ctx.strokeRect(x + 4, y + 4, 248, 120);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // The boards in the world are much wider than the atlas regions.
    // Scale glyphs to the surface aspect instead of stretching the words.
    ctx.save();
    ctx.translate(x + 128, y);
    ctx.scale(2 * spec.size[1] / spec.size[0], 1);
    ctx.font = '400 58px "Lilita One", sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#152242';
    ctx.strokeText(spec.title, 0, 46);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(spec.title, 0, 46);
    ctx.font = '600 32px "Fredoka", sans-serif';
    ctx.strokeText(spec.subtitle, 0, 96);
    ctx.fillStyle = spec.accent;
    ctx.fillText(spec.subtitle, 0, 96);
    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 4;
  return tex;
}

export class ArenaDecor {
  readonly group = new THREE.Group();
  private alarmMesh: THREE.InstancedMesh | null = null;
  private coinPilesMesh: THREE.InstancedMesh | null = null;
  private alarmMat: THREE.MeshStandardMaterial;
  private alarmPositions: THREE.Vector3[] = [
    new THREE.Vector3(-14, 4.75, -43),
    new THREE.Vector3(14, 4.75, -43),
    new THREE.Vector3(-14, 4.75, -62),
    new THREE.Vector3(14, 4.75, -62),
  ];
  private dummy = new THREE.Object3D();
  private readonly alarmBaseCol = new THREE.Color(0xb86e18);
  private readonly alarmPeakCol = new THREE.Color(0xff3848);
  private readonly alarmLowCol = new THREE.Color(0xff9438);
  private elapsed = 0;
  private lastColorKey = '';

  constructor(private store: GameStore) {
    this.group.name = 'arena_decor_root';
    this.alarmMat = new THREE.MeshStandardMaterial({
      color: 0xffb020,
      roughness: 0.75,
      metalness: 0,
      emissive: 0xffb020,
      emissiveIntensity: 0.55,
    });
    this.buildSigns();
    this.buildZone3CoinPiles();
    this.buildZone3Alarms();
  }

  private buildSigns(): void {
    const tex = createSignAtlasTexture();
    if (!tex) return;

    const geos: THREE.BufferGeometry[] = [];
    SIGN_SPECS.forEach((spec, idx) => {
      const geo = new THREE.PlaneGeometry(spec.size[0], spec.size[1]);
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const u0 = col * 0.5;
      const u1 = u0 + 0.5;
      const v0 = row * 0.5;
      const v1 = v0 + 0.5;
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      uv.setXY(0, u0, v0);
      uv.setXY(1, u1, v0);
      uv.setXY(2, u0, v1);
      uv.setXY(3, u1, v1);
      if (spec.rotY !== 0) geo.rotateY(spec.rotY);
      geo.translate(spec.pos[0], spec.pos[1], spec.pos[2]);
      geos.push(geo);
    });

    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) return;

    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      side: THREE.DoubleSide,
      roughness: 0.75,
      metalness: 0,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: 0.16,
    });
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = 'arena_zone_signs';
    mesh.castShadow = false;
    this.group.add(mesh);
  }

  private buildZone3CoinPiles(): void {
    const cylA = new THREE.CylinderGeometry(0.45, 0.62, 0.45, 8);
    cylA.translate(0, 0.225, 0);
    const cylB = new THREE.CylinderGeometry(0.32, 0.44, 0.35, 8);
    cylB.translate(0.42, 0.175, 0.24);
    const cylC = new THREE.CylinderGeometry(0.28, 0.38, 0.58, 8);
    cylC.translate(-0.35, 0.29, -0.2);

    const merged = mergeGeometries([cylA, cylB, cylC], false);
    cylA.dispose();
    cylB.dispose();
    cylC.dispose();
    if (!merged) return;

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffc531,
      roughness: 0.3,
      metalness: 0.45,
    });
    const positions: Array<[number, number, number]> = [
      [-24, 0, -35],
      [24, 0, -35],
      [-25, 0, -50],
      [25, 0, -50],
      [-24, 0, -68],
      [24, 0, -68],
      [-7.5, 0, -66],
      [7.5, 0, -66],
      [-5.5, 0.5, -56],
      [5.5, 0.5, -56],
    ];
    const inst = new THREE.InstancedMesh(merged, mat, positions.length);
    inst.name = 'arena_z3_coins';
    inst.castShadow = false;
    positions.forEach(([x, y, z], i) => {
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, i * 0.9, 0);
      this.dummy.scale.setScalar(0.95 + (i % 3) * 0.2);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    this.coinPilesMesh = inst;
    this.group.add(inst);
  }

  private buildZone3Alarms(): void {
    const housing = new THREE.BoxGeometry(0.55, 0.35, 0.55);
    const bar = new THREE.BoxGeometry(1.15, 0.24, 0.32);
    bar.translate(0, 0.28, 0);
    const merged = mergeGeometries([housing, bar], false);
    housing.dispose();
    bar.dispose();
    if (!merged) return;

    this.alarmMesh = new THREE.InstancedMesh(merged, this.alarmMat, this.alarmPositions.length);
    this.alarmMesh.name = 'arena_z3_alarms';
    this.alarmMesh.castShadow = false;
    this.group.add(this.alarmMesh);
    this.update(0);
  }

  update(dt: number, activeZones?: Record<ZoneId, boolean>): void {
    const z3Active = !activeZones || activeZones.z3 !== false;
    if (this.coinPilesMesh) this.coinPilesMesh.visible = z3Active;
    if (!this.alarmMesh) return;
    this.alarmMesh.visible = z3Active;
    if (!z3Active) return;

    this.elapsed += dt;
    const alerted = this.store.wardenState === 'ALERT' || this.store.wardenState === 'CHASE';
    const reduceFlashing = this.store.state.settings.reduceFlashing;

    if (alerted) {
      if (reduceFlashing) {
        if (this.lastColorKey !== 'alert_steady') {
          this.alarmMat.color.copy(this.alarmPeakCol);
          this.alarmMat.emissive.copy(this.alarmPeakCol);
          this.alarmMat.emissiveIntensity = 0.85;
          this.lastColorKey = 'alert_steady';
        }
      } else {
        // Smooth <= 1.2 Hz sinusoidal pulse (well under WCAG 2.3.1 3 Hz threshold)
        const t = 0.5 + 0.5 * Math.sin(this.elapsed * Math.PI * 2 * 1.2);
        this.alarmMat.color.lerpColors(this.alarmLowCol, this.alarmPeakCol, t);
        this.alarmMat.emissive.copy(this.alarmMat.color);
        this.alarmMat.emissiveIntensity = 0.45 + t * 0.55;
        this.lastColorKey = 'alert_pulse';
      }
    } else if (this.lastColorKey !== 'idle') {
      this.alarmMat.color.copy(this.alarmBaseCol);
      this.alarmMat.emissive.copy(this.alarmBaseCol);
      this.alarmMat.emissiveIntensity = 0.4;
      this.lastColorKey = 'idle';
    }

    const spinSpeed = alerted ? (reduceFlashing ? 1.2 : 3.0) : 1.0;
    this.alarmPositions.forEach((pos, idx) => {
      this.dummy.position.copy(pos);
      this.dummy.rotation.set(0, this.elapsed * spinSpeed + idx * 1.1, 0);
      this.dummy.scale.setScalar(alerted ? 1.15 : 0.92);
      this.dummy.updateMatrix();
      this.alarmMesh!.setMatrixAt(idx, this.dummy.matrix);
    });
    this.alarmMesh.instanceMatrix.needsUpdate = true;
  }
}
