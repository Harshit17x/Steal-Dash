import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EventBus } from './EventBus';
import type { InputManager, InputSnapshot } from './InputManager';
import type { AABB } from './Physics';

export function raycastCollidersDistance(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  colliders: readonly AABB[],
  radius = 0
): number {
  let closest = maxDist;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i]!;
    if (c.enabled === false) continue;

    let tmin = 0;
    let tmax = closest;

    if (Math.abs(dx) < 1e-8) {
      if (ox < (c.minX - radius) || ox > (c.maxX + radius)) continue;
    } else {
      const inv = 1 / dx;
      let t1 = ((c.minX - radius) - ox) * inv;
      let t2 = ((c.maxX + radius) - ox) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    if (Math.abs(dy) < 1e-8) {
      if (oy < (c.minY - radius) || oy > (c.maxY + radius)) continue;
    } else {
      const inv = 1 / dy;
      let t1 = ((c.minY - radius) - oy) * inv;
      let t2 = ((c.maxY + radius) - oy) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    if (Math.abs(dz) < 1e-8) {
      if (oz < (c.minZ - radius) || oz > (c.maxZ + radius)) continue;
    } else {
      const inv = 1 / dz;
      let t1 = ((c.minZ - radius) - oz) * inv;
      let t2 = ((c.maxZ + radius) - oz) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    if (tmin > 0.05 && tmin < closest) {
      closest = tmin;
    }
  }
  return closest;
}

const IDLE_INPUT_SNAPSHOT: InputSnapshot = {
  moveX: 0,
  moveZ: 0,
  jumpPressed: false,
  jumpHeld: false,
  gadgetPressed: false,
  interactPressed: false,
  emotePressed: false,
  cameraYawDelta: 0,
  cameraPitchDelta: 0,
  cameraZoomDelta: 0,
};

export type ZoneLightId = 'hub' | 'z1' | 'z2' | 'z3';

export interface ZoneLightProfile {
  hemiSky: number;
  fogColor: number;
  sunIntensity: number;
}

export const ZONE_LIGHT_PROFILES: Record<ZoneLightId, ZoneLightProfile> = {
  hub: { hemiSky: 0xcfe8ff, fogColor: 0xbfe3ff, sunIntensity: 2.4 },
  z1: { hemiSky: 0xd8eeff, fogColor: 0xc4e7ff, sunIntensity: 2.4 },
  z2: { hemiSky: 0xf3d4f0, fogColor: 0xdac4ee, sunIntensity: 2.3 },
  z3: { hemiSky: 0xf0e0ba, fogColor: 0xd4cab2, sunIntensity: 2.0 },
};

/** C3 night look: moonlit blue, still readable (sun dims to ~30%, not black). */
export const NIGHT_LIGHT = {
  hemiSky: 0x6273b8,
  fog: 0x26335f,
  sun: 0x9fb6ff,
  skyTop: 0x0d1636,
  skyHorizon: 0x2c3c72,
  skyBottom: 0x1a2650,
  sunDim: 0.7,
  hemiDim: 0.3,
};

export interface SimCallbacks {
  onFixedTick: (dt: number, input: InputSnapshot, elapsedSimTime: number) => void;
  onVisualUpdate: (visualDt: number, elapsedTime: number) => void;
  onInterpolate?: (alpha: number) => void;
}

const SHADOW_FORWARD_TMP = new THREE.Vector3();
const SHADOW_RIGHT_TMP = new THREE.Vector3();
const SHADOW_UP_TMP = new THREE.Vector3();
const WORLD_UP_TMP = new THREE.Vector3(0, 1, 0);

/**
 * Snap directional-light follow target to multiples of a single shadow-map texel
 * along the light's X/Y axes so shadow edges never crawl while moving.
 */
export function computeTexelSnappedShadowTarget(
  target: THREE.Vector3,
  sunOffset: THREE.Vector3,
  frustumWidth: number,
  mapSize: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const texel = frustumWidth / Math.max(1, mapSize);
  SHADOW_FORWARD_TMP.copy(sunOffset).normalize();
  SHADOW_RIGHT_TMP.crossVectors(WORLD_UP_TMP, SHADOW_FORWARD_TMP);
  if (SHADOW_RIGHT_TMP.lengthSq() < 1e-6) {
    SHADOW_RIGHT_TMP.set(1, 0, 0);
  } else {
    SHADOW_RIGHT_TMP.normalize();
  }
  SHADOW_UP_TMP.crossVectors(SHADOW_FORWARD_TMP, SHADOW_RIGHT_TMP).normalize();

  const u = Math.round(target.dot(SHADOW_RIGHT_TMP) / texel) * texel;
  const v = Math.round(target.dot(SHADOW_UP_TMP) / texel) * texel;
  const w = Math.round(target.dot(SHADOW_FORWARD_TMP) / texel) * texel;

  out
    .set(0, 0, 0)
    .addScaledVector(SHADOW_RIGHT_TMP, u)
    .addScaledVector(SHADOW_UP_TMP, v)
    .addScaledVector(SHADOW_FORWARD_TMP, w);
  return out;
}

export type AdaptiveQualityTier = 0 | 1 | 2 | 3 | 4;

/**
 * Automatic silent quality scaler:
 * - If avg FPS < 50 for 3s -> step down: shadows off (1) -> DPR 1 (2) -> particles 0.5x (3) -> decor hidden (4).
 * - If avg FPS > 58 for 20s -> step back up one tier cleanly.
 */
export class AdaptiveQualityController {
  private tier: AdaptiveQualityTier = 0;
  private lowFpsSec = 0;
  private highFpsSec = 0;

  getTier(): AdaptiveQualityTier {
    return this.tier;
  }

  reset(): void {
    this.tier = 0;
    this.lowFpsSec = 0;
    this.highFpsSec = 0;
  }

  update(avgFps: number, dt: number): { changed: boolean; tier: AdaptiveQualityTier } {
    if (dt <= 0) return { changed: false, tier: this.tier };
    if (avgFps < 50) {
      this.highFpsSec = 0;
      this.lowFpsSec += dt;
      if (this.lowFpsSec >= 3.0 && this.tier < 4) {
        this.lowFpsSec = 0;
        this.tier = (this.tier + 1) as AdaptiveQualityTier;
        return { changed: true, tier: this.tier };
      }
    } else if (avgFps > 58 && this.tier > 0) {
      this.lowFpsSec = 0;
      this.highFpsSec += dt;
      if (this.highFpsSec >= 20.0) {
        this.highFpsSec = 0;
        this.tier = (this.tier - 1) as AdaptiveQualityTier;
        return { changed: true, tier: this.tier };
      }
    } else {
      this.lowFpsSec = Math.max(0, this.lowFpsSec - dt * 0.5);
      this.highFpsSec = Math.max(0, this.highFpsSec - dt * 0.5);
    }
    return { changed: false, tier: this.tier };
  }
}

export interface EngineMetrics {
  fps: number;
  drawCalls: number;
  triangles: number;
}

const FIXED_DT = 1 / 60;
const MAX_FRAME_DELTA = 0.1;
const MAX_SUBSTEPS = 6;

export class GameEngine {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;

  private dirLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  /** C3 day/night: 0 = day, 1 = night. Blended into lights/sky/fog via uniforms only. */
  private nightFactor = 0;
  private daySky = { top: new THREE.Color(0x5aa9ff), horizon: new THREE.Color(0xbfe3ff), bottom: new THREE.Color(0x9dd1ff) };
  private dayFogHex = 0xbfe3ff;
  private daySunHex = 0xfff3dc;
  private nightTmp = new THREE.Color();
  private skyDome: THREE.Mesh;
  private skyUniforms: {
    topColor: { value: THREE.Color };
    horizonColor: { value: THREE.Color };
    bottomColor: { value: THREE.Color };
    sunColor: { value: THREE.Color };
    sunDirection: { value: THREE.Vector3 };
  };
  private cloudLayers: Array<{
    mesh: THREE.InstancedMesh;
    items: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; speed: number }>;
  }> = [];
  private cloudDummy = new THREE.Object3D();

  private adPaused = false;
  private readonly openModals=new Set<string>();
  private tabHidden = false;
  private titleMode = false;
  private mapView: ZoneLightId | null = null;
  private readonly mapCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 210);
  private wallLift = 0;
  private quality: 'low' | 'high' = 'high';

  private rafId: number | null = null;
  private lastTimeMs = 0;
  private accumulator = 0;
  private simTime = 0;
  private visualTime = 0;

  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private readonly adaptiveQuality = new AdaptiveQualityController();
  private onAdaptiveParticleScale?: (scale: number) => void;
  private onAdaptiveDecorVisible?: (visible: boolean) => void;

  // Third-person camera orbit
  private camYaw = -1.5;
  private parkour = false;
  private parkourBlend = 0;

  private arenaView=false;
  private arenaBlend=0;

  setParkourCamera(inside: boolean, arena=false): void {
    this.arenaView=arena;
    this.parkour = inside;
  }

  private camPitch = 0.45;
  private camDistance = 11.0;
  private currentCamDistance = 11.0;
  private camTarget = new THREE.Vector3(-38, 1.4, -4);
  private camLookSmooth = new THREE.Vector3(-38, 1.4, -4);
  private camLookAheadTarget = new THREE.Vector3();
  private camLookAheadSmooth = new THREE.Vector3();
  private staticColliders: readonly AABB[] = [];
  private manualCamIdleTimer = 0;
  private autoFollowEnabled = false;
  private playerYawTarget = -1.5;
  private playerMoving = false;

  private introSwoopActive = false;
  private introSwoopElapsed = 0;
  private introSwoopDuration = 2.0;
  private introSwoopFrom = new THREE.Vector3(0, 22, -64);

  private shakeIntensity = 0;
  private shakeTimer = 0;
  private shakeDuration = 0.28;
  private baseFov = 62;
  private fovOffset = 0;
  private dashFovTimer = 0;
  private slowMoScale = 1.0;
  private slowMoTimer = 0;
  private pullBackTimer = 0;
  private pullBackDuration = 1.5;
  private pullBackExtra = 0;
  private reduceFlashing = false;
  private goldenHourActive = false;

  private readonly sunOffset = new THREE.Vector3(22, 28, 14);
  private readonly lookPosTmp = new THREE.Vector3();
  private readonly snappedShadowTmp = new THREE.Vector3();
  private readonly prevSnappedShadow = new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN);
  private readonly zoneHemiTargetTmp = new THREE.Color();
  private readonly zoneFogTargetTmp = new THREE.Color();

  private callbacks: SimCallbacks | null = null;
  private boundResize = () => this.handleResize();
  private boundVisibility = () => {
    this.tabHidden = document.hidden;
    if (!document.hidden) {
      this.lastTimeMs = performance.now();
    }
  };

  constructor(
    private canvas: HTMLCanvasElement,
    private input: InputManager,
    private bus: EventBus
  ) {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xbfe3ff, 126, 180);

    this.camera = new THREE.PerspectiveCamera(
      56,
      Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
      0.25, // camera may hug walls (min follow 0.25 m, 0.35 m clearance); 0.25 keeps depth precision
      180
    );

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft was removed in r187 (it silently fell back to PCF)

    // Sky dome: bright daytime gradient with warm sun glow.
    const skyGeo = new THREE.SphereGeometry(140, 24, 12);
    this.skyUniforms = {
      topColor: { value: new THREE.Color(0x5aa9ff) },
      horizonColor: { value: new THREE.Color(0xbfe3ff) },
      bottomColor: { value: new THREE.Color(0x9dd1ff) },
      sunColor: { value: new THREE.Color(0xfff4cf) },
      sunDirection: { value: new THREE.Vector3(0.55, 0.7, 0.35).normalize() },
    };
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 bottomColor;
        uniform vec3 sunColor;
        uniform vec3 sunDirection;
        varying vec3 vDir;
        void main() {
          vec3 dir = normalize(vDir);
          float h = dir.y;
          vec3 col = mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55));
          col = mix(col, bottomColor, smoothstep(0.0, -0.28, h));
          float sun = pow(max(dot(dir, normalize(sunDirection)), 0.0), 380.0);
          float glow = pow(max(dot(dir, normalize(sunDirection)), 0.0), 7.0);
          col += sunColor * (sun * 1.6 + glow * 0.14);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.name = 'sky_dome';
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -1000;
    this.scene.add(this.skyDome);

    this.buildDaytimeBackdrop();

    // Soft studio environment gives the flat palette materials believable
    // ambient specular without shipping an HDR asset.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.12;
    room.dispose();
    pmrem.dispose();

    // 1 HemisphereLight + 1 DirectionalLight per performance budget
    this.hemiLight = new THREE.HemisphereLight(0xcfe8ff, 0x8a7a62, 0.75);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff3dc, 2.4);
    this.dirLight.position.copy(this.sunOffset);
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.camera.near = 10;
    this.dirLight.shadow.camera.far = 70;
    this.dirLight.shadow.camera.left = -18;
    this.dirLight.shadow.camera.right = 18;
    this.dirLight.shadow.camera.top = 18;
    this.dirLight.shadow.camera.bottom = -18;
    this.dirLight.shadow.bias = -0.0005;
    this.dirLight.shadow.normalBias = 0.02;
    this.dirLight.shadow.radius = 3;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    this.applyQualitySettings(this.detectDefaultQuality());
    this.handleResize();

    window.addEventListener('resize', this.boundResize);
    document.addEventListener('visibilitychange', this.boundVisibility);

    this.bus.on('QUALITY_CHANGED', ({ quality }) => this.applyQualitySettings(quality));
    this.bus.on('REDUCE_FLASHING_CHANGED', ({ enabled }) => this.setReduceFlashing(enabled));
    this.bus.on('MODAL_OPENED', ({modalId}) => {
      this.input.clearInput();
      this.openModals.add(modalId);
    });
    this.bus.on('MODAL_CLOSED', ({modalId}) => {
      this.input.clearInput();
      this.openModals.delete(modalId);
      this.lastTimeMs = performance.now();
    });
    this.bus.on('PLAYER_CAUGHT', () => this.triggerCameraShake(0.42, 0.28));
    this.bus.on('GADGET_USED', ({ gadgetId }) => {
      if (gadgetId === 'dash') this.triggerDashFovKick(4, 1.5);
    });
    this.bus.on('LOOT_PICKED_UP', ({ loot }) => {
      if (loot.rarity === 'mythic') this.triggerSlowMo(0.4, 0.15);
    });
  }

  private detectDefaultQuality(): 'low' | 'high' {
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const lowMem = ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
    return isMobile || lowMem ? 'low' : 'high';
  }

  applyQualitySettings(quality: 'low' | 'high'): void {
    this.quality = quality;
    this.adaptiveQuality.reset();
    this.applyEffectiveQualityState();
  }

  setAdaptiveCallbacks(opts: {
    onParticleScale?: (scale: number) => void;
    onDecorVisible?: (visible: boolean) => void;
  }): void {
    this.onAdaptiveParticleScale = opts.onParticleScale;
    this.onAdaptiveDecorVisible = opts.onDecorVisible;
    this.applyEffectiveQualityState();
  }

  getAdaptiveQualityTier(): AdaptiveQualityTier {
    return this.adaptiveQuality.getTier();
  }

  private applyEffectiveQualityState(): void {
    const tier = this.adaptiveQuality.getTier();
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const rawDpr = window.devicePixelRatio || 1;
    const baseDpr = this.quality === 'low' || isMobile ? 1 : Math.min(rawDpr, 1.75);
    const effectiveDpr = tier >= 2 ? 1 : baseDpr;
    this.renderer.setPixelRatio(effectiveDpr);

    const shadowsEnabled = this.quality === 'high' && !isMobile && tier < 1;
    this.renderer.shadowMap.enabled = shadowsEnabled;
    this.dirLight.castShadow = shadowsEnabled;
    this.scene.environmentIntensity = 0.12;

    this.onAdaptiveParticleScale?.(tier >= 3 ? 0.5 : 1.0);
    this.onAdaptiveDecorVisible?.(tier < 4);
  }

  setMapView(zone: ZoneLightId | null): void {
    this.mapView = zone;
    // Crop the live world at bridge ends. A tall phone view otherwise includes
    // neighboring islands, their hazards and the studio props off the map.
    if (zone) {
      const bounds = {
        hub: [-57, 59, -14.9, 69], z1: [-114, -44.9, -9, 58],
        z2: [-111, -34, -61, 1.91], z3: [-35, 59, -81, -11.5],
      } as const;
      const [left, right, north, south] = bounds[zone];
      this.renderer.clippingPlanes = [
        new THREE.Plane(new THREE.Vector3(1, 0, 0), -left),
        new THREE.Plane(new THREE.Vector3(-1, 0, 0), right),
        new THREE.Plane(new THREE.Vector3(0, 0, 1), -north),
        new THREE.Plane(new THREE.Vector3(0, 0, -1), south),
      ];
    } else {
      this.renderer.clippingPlanes = [];
      this.dirLight.target.position.set(0, 0, 0);
      this.dirLight.position.copy(this.sunOffset);
    }
    this.prevSnappedShadow.setScalar(Infinity);
    for (const layer of this.cloudLayers) layer.mesh.visible = !zone;
    const birds = this.scene.getObjectByName('advanced_birds');
    if (birds) birds.visible = !zone;
    const shadow = this.dirLight.shadow.camera;
    shadow.zoom = !zone ? 1 : zone === 'hub' ? 0.27 : 0.4;
    shadow.far = zone ? 154 : 70;
    shadow.updateProjectionMatrix();
  }

  // Render the actual arena from above without changing the gameplay camera.
  private overview(zone: ZoneLightId): THREE.OrthographicCamera {
    const views = {
      hub: [1, 26, 122, 81], z1: [-79.5, 24.5, 76, 73],
      z2: [-72.5, -30, 85, 72], z3: [12, -47, 102, 84],
    } as const;
    const [x, z, width, depth] = views[zone];
    const cam = this.mapCamera;
    const h = Math.max(depth, width / this.camera.aspect) / 2;
    cam.top = h;
    cam.bottom = -h;
    cam.right = h * this.camera.aspect;
    cam.left = -cam.right;
    if (zone === 'z1') cam.position.set(x + 58, 76, z);
    else cam.position.set(x, 76, z + 58);
    cam.lookAt(x, 0, z);
    cam.updateProjectionMatrix();
    return cam;
  }

  setTitleMode(enabled: boolean): void {
    this.setMapView(null);
    this.titleMode = enabled;
    if (enabled) {
      this.camDistance = this.currentCamDistance = 35;
      this.camPitch = 0.63;
      this.camYaw = -0.22;
      this.setCameraTarget(0, 2.0, 12.0, true);
    } else {
      this.camDistance = this.currentCamDistance = 12;
      this.camPitch = 0.5;
      this.camYaw = Math.PI / 2;
    }
  }

  /** Current follow distance (shrinks when a wall is behind the player). */
  getCameraFollowDistance(): number {
    return this.currentCamDistance;
  }

  setStaticColliders(colliders: readonly AABB[]): void {
    this.staticColliders = colliders.filter(c => !c.cameraCutaway);
  }

  setAutoFollow(enabled: boolean): void {
    this.autoFollowEnabled = enabled;
  }

  setPlayerMoveContext(yaw: number, isMoving: boolean): void {
    this.playerYawTarget = yaw;
    this.playerMoving = isMoving;
  }

  getCameraPosition(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.camera.position);
  }

  resetFollowCamera(yaw: number): void {
    this.camYaw = yaw;
    this.camPitch = 0.52;
    this.camDistance = 12;
    this.manualCamIdleTimer = 0;
    this.introSwoopActive = false;
    this.wallLift = 0;
    this.camLookSmooth.copy(this.camTarget);
    this.camLookAheadSmooth.set(0, 0, 0);
  }

  setCameraYaw(yaw: number): void {
    this.camYaw = yaw;
  }

  isTitleMode(): boolean {
    return this.titleMode;
  }

  startIntroSwoop(from: THREE.Vector3, durationSec = 2.0): void {
    this.introSwoopFrom.copy(from);
    this.introSwoopDuration = Math.max(0.1, durationSec);
    this.introSwoopElapsed = 0;
    this.introSwoopActive = true;
  }

  skipIntroSwoop(): void {
    this.introSwoopActive = false;
  }

  isIntroSwooping(): boolean {
    return this.introSwoopActive;
  }

  precompile(): void {
    this.renderer.compile(this.scene, this.camera);
  }

  setReduceFlashing(enabled: boolean): void {
    this.reduceFlashing = enabled;
    if (enabled) {
      this.shakeTimer = 0;
      this.shakeIntensity = 0;
    }
  }

  triggerCameraShake(intensity = 0.42, duration = 0.28): void {
    if (this.reduceFlashing) return;
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeDuration = Math.max(0.05, duration);
    this.shakeTimer = this.shakeDuration;
  }

  triggerDashFovKick(extraDeg = 4, duration = 1.5): void {
    this.dashFovTimer = Math.max(this.dashFovTimer, duration);
    void extraDeg;
  }

  /** Smooth temporary camera pull-back (e.g. 1.5 s floor-built celebration). */
  triggerCameraPullBack(durationSec = 1.5, extraDistance = 5.5): void {
    this.pullBackDuration = Math.max(0.2, durationSec);
    this.pullBackTimer = this.pullBackDuration;
    this.pullBackExtra = Math.max(0, extraDistance);
  }

  triggerSlowMo(scale = 0.4, duration = 0.15): void {
    this.slowMoScale = Math.max(0.1, Math.min(1.0, scale));
    this.slowMoTimer = Math.max(0, duration);
  }

  getEffectiveTimeScale(): number {
    return this.slowMoTimer > 0 ? this.slowMoScale : 1.0;
  }

  getShadowExtent(): number {
    return this.dirLight.shadow.camera.right;
  }

  isShadowsEnabled(): boolean {
    return this.renderer.shadowMap.enabled;
  }

  getLightingDebug(): {
    sunIntensity: number;
    hemiIntensity: number;
    environmentIntensity: number;
    fogNear: number;
    fogFar: number;
    shadowsEnabled: boolean;
  } {
    const fog = this.scene.fog instanceof THREE.Fog ? this.scene.fog : null;
    return {
      sunIntensity: this.dirLight.intensity,
      hemiIntensity: this.hemiLight.intensity,
      environmentIntensity: this.scene.environmentIntensity,
      fogNear: fog?.near ?? 0,
      fogFar: fog?.far ?? 0,
      shadowsEnabled: this.renderer.shadowMap.enabled,
    };
  }

  updateZoneLighting(zone: ZoneLightId, dt: number): void {
    const profile = ZONE_LIGHT_PROFILES[zone];
    const alpha = Math.min(1, Math.max(0, dt) * 3.0);

    this.zoneHemiTargetTmp.setHex(profile.hemiSky);
    const n = this.nightFactor;
    if (n > 0) this.zoneHemiTargetTmp.lerp(this.nightTmp.setHex(NIGHT_LIGHT.hemiSky), n);
    this.hemiLight.color.lerp(this.zoneHemiTargetTmp, alpha);

    if (this.scene.fog instanceof THREE.Fog) {
      if (!(this.goldenHourActive && !this.reduceFlashing)) this.zoneFogTargetTmp.setHex(profile.fogColor);
      else this.zoneFogTargetTmp.setHex(this.dayFogHex);
      if (n > 0) this.zoneFogTargetTmp.lerp(this.nightTmp.setHex(NIGHT_LIGHT.fog), n);
      this.scene.fog.color.lerp(this.zoneFogTargetTmp, alpha);
    }

    this.dirLight.intensity = THREE.MathUtils.lerp(
      this.dirLight.intensity,
      profile.sunIntensity * (1 - NIGHT_LIGHT.sunDim * n),
      alpha
    );
    this.hemiLight.intensity = 1.47 * (1 - NIGHT_LIGHT.hemiDim * n);
    this.scene.environmentIntensity = 0.12 * (1 - 0.3 * n);
  }

  /** C3: set how "night" it is (0..1). Smooth input → smooth lighting; no shader recompiles. */
  setNightFactor(f: number): void {
    const n = Math.max(0, Math.min(1, f));
    if (Math.abs(n - this.nightFactor) < 1e-4) return;
    this.nightFactor = n;
    this.applySky();
  }

  getNightFactor(): number {
    return this.nightFactor;
  }

  private applySky(): void {
    const n = this.nightFactor;
    const u = this.skyUniforms;
    u.topColor.value.copy(this.daySky.top).lerp(this.nightTmp.setHex(NIGHT_LIGHT.skyTop), n);
    u.horizonColor.value.copy(this.daySky.horizon).lerp(this.nightTmp.setHex(NIGHT_LIGHT.skyHorizon), n);
    u.bottomColor.value.copy(this.daySky.bottom).lerp(this.nightTmp.setHex(NIGHT_LIGHT.skyBottom), n);
    this.dirLight.color.setHex(this.daySunHex).lerp(this.nightTmp.setHex(NIGHT_LIGHT.sun), n);
  }

  setSkyGoldenHour(active: boolean): void {
    this.goldenHourActive = active;
    if (active && !this.reduceFlashing) {
      this.daySky.top.setHex(0xff9f43);
      this.daySky.horizon.setHex(0xffe19c);
      this.daySky.bottom.setHex(0xffc978);
      this.dayFogHex = 0xffe19c;
      this.daySunHex = 0xffcf70;
    } else {
      this.daySky.top.setHex(0x5aa9ff);
      this.daySky.horizon.setHex(0xbfe3ff);
      this.daySky.bottom.setHex(0x9dd1ff);
      this.dayFogHex = 0xbfe3ff;
      this.daySunHex = 0xfff3dc;
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.setHex(this.dayFogHex).lerp(this.nightTmp.setHex(NIGHT_LIGHT.fog), this.nightFactor);
    }
    this.applySky();
  }

  setAdPaused(paused: boolean): void {
    this.adPaused = paused;
    if (!paused) {
      this.lastTimeMs = performance.now();
    }
  }

  isSimulationPaused(): boolean {
    return this.adPaused || this.openModals.size>0 || this.tabHidden;
  }

  getCameraYaw(): number {
    return this.camYaw;
  }

  setCameraTarget(
    x: number,
    y: number,
    z: number,
    snap = false,
    moveVelX = 0,
    moveVelZ = 0
  ): void {
    this.camTarget.set(x, y + 1.4, z);
    const speed = Math.hypot(moveVelX, moveVelZ);
    if (speed > 0.35) {
      const lead = Math.min(1.15, speed * 0.14);
      this.camLookAheadTarget.set((moveVelX / speed) * lead, 0, (moveVelZ / speed) * lead);
    } else {
      this.camLookAheadTarget.set(0, 0, 0);
    }
    if (snap || this.camTarget.distanceToSquared(this.camLookSmooth) > 100) {
      this.wallLift = 0;
      this.currentCamDistance = this.camDistance;
      this.camLookSmooth.copy(this.camTarget);
      this.camLookAheadSmooth.copy(this.camLookAheadTarget);
    }
  }

  start(callbacks: SimCallbacks): void {
    this.callbacks = callbacks;
    this.lastTimeMs = performance.now();
    const tick = (nowMs: number) => {
      this.rafId = requestAnimationFrame(tick);
      this.stepFrame(nowMs);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.boundResize);
    document.removeEventListener('visibilitychange', this.boundVisibility);
    this.renderer.dispose();
  }

  getMetrics(): EngineMetrics {
    return {
      fps: Math.round(this.currentFps),
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
  }

  getRenderInfo(): { quality: 'low' | 'high'; shadows: boolean; pixelRatio: number } {
    return {
      quality: this.quality,
      shadows: this.renderer.shadowMap.enabled,
      pixelRatio: this.renderer.getPixelRatio(),
    };
  }

  debugSetShadows(enabled: boolean): void {
    this.renderer.shadowMap.enabled = enabled;
    this.dirLight.castShadow = enabled;
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const mat = mesh.material;
      if (!mat) return;
      for (const m of Array.isArray(mat) ? mat : [mat]) {
        m.needsUpdate = true;
      }
    });
  }

  debugScene(): Array<Record<string, unknown>> {
    const rows: Array<Record<string, unknown>> = [];
    this.scene.traverse((obj) => {
      rows.push({
        name: obj.name,
        type: obj.type,
        parent: obj.parent?.name ?? '',
        castShadow: (obj as THREE.Mesh).castShadow ?? null,
        receiveShadow: (obj as THREE.Mesh).receiveShadow ?? null,
        visible: obj.visible,
      });
    });
    return rows;
  }

  debugSetCastShadow(prefix: string, enabled: boolean): number {
    let count = 0;
    this.scene.traverse((obj) => {
      if (!obj.name.startsWith(prefix)) return;
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = enabled;
        count += 1;
      }
    });
    return count;
  }

  debugSetVisible(prefix: string, visible: boolean): number {
    let count = 0;
    this.scene.traverse((obj) => {
      if (!obj.name.startsWith(prefix)) return;
      obj.visible = visible;
      count += 1;
    });
    return count;
  }

  debugPick(ndcX: number, ndcY: number): Record<string, unknown> | null {
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = raycaster.intersectObjects(this.scene.children, true)[0];
    if (!hit) return null;
    const mesh = hit.object as THREE.Mesh;
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    let uv: [number, number] | null = null;
    if (hit.face && mesh.geometry?.attributes.uv) {
      const uvAttr = mesh.geometry.attributes.uv;
      const index = hit.face.a;
      uv = [uvAttr.getX(index), uvAttr.getY(index)];
    }
    return {
      object: hit.object.name || hit.object.type,
      parent: hit.object.parent?.name ?? '',
      point: [hit.point.x, hit.point.y, hit.point.z],
      normal: hit.face ? [hit.face.normal.x, hit.face.normal.y, hit.face.normal.z] : null,
      faceIndex: hit.faceIndex ?? null,
      uv,
      material: material?.type ?? '',
      visible: hit.object.visible,
    };
  }

  private handleResize(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private stepFrame(nowMs: number): void {
    const rawDelta = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;
    const clampedDt = Math.min(Math.max(rawDelta, 0), MAX_FRAME_DELTA);

    this.fpsAccum += rawDelta > 0 ? rawDelta : FIXED_DT;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = this.fpsFrames / this.fpsAccum;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (!this.isSimulationPaused() && !this.titleMode) {
      const res = this.adaptiveQuality.update(this.currentFps, clampedDt);
      if (res.changed) {
        this.applyEffectiveQualityState();
      }
    }

    if (this.adPaused) {
      return;
    }

    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - clampedDt);
      if (this.slowMoTimer <= 0) {
        this.slowMoScale = 1.0;
      }
    }
    const simDt = clampedDt * this.getEffectiveTimeScale();

    if (!this.isSimulationPaused() && this.callbacks) {
      this.accumulator += simDt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS && !this.isSimulationPaused()) {
        const rawSnapshot = this.input.poll();
        const snapshot = this.titleMode ? IDLE_INPUT_SNAPSHOT : rawSnapshot;
        if (!this.titleMode) {
          this.updateCameraAngles(snapshot, FIXED_DT);
        }
        this.simTime += FIXED_DT;
        this.callbacks.onFixedTick(FIXED_DT, snapshot, this.simTime);
        this.accumulator -= FIXED_DT;
        steps += 1;
      }
      if (steps >= MAX_SUBSTEPS && this.accumulator >= FIXED_DT) {
        this.accumulator %= FIXED_DT;
      }
    }

    this.visualTime += clampedDt;
    this.updateBackdrop(clampedDt);
    const alpha = this.isSimulationPaused() ? 1 : Math.min(1, this.accumulator / FIXED_DT);
    this.callbacks?.onInterpolate?.(alpha);
    this.updateCameraTransform(clampedDt);
    this.callbacks?.onVisualUpdate(clampedDt, this.visualTime);
    if (this.mapView) {
      const map = this.overview(this.mapView);
      this.dirLight.target.position.copy(map.position).addScaledVector(map.getWorldDirection(this.snappedShadowTmp), Math.hypot(76, 58));
      this.dirLight.position.copy(this.dirLight.target.position).addScaledVector(this.sunOffset, 1.95);
      this.renderer.render(this.scene, map);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private buildDaytimeBackdrop(): void {
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
    const cloudParts: Array<[number, number, number, number, number, number]> = [
      [0, 0, 0, 5.6, 1.7, 3.2],
      [-2.1, -0.3, 0, 3.2, 1.2, 2.5],
      [2.0, -0.2, 0.2, 3.0, 1.3, 2.4],
      [-0.6, 0.75, -0.1, 3.0, 1.1, 2.4],
    ];
    const partGeos = cloudParts.map(([x, y, z, w, h, d]) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      return g;
    });
    const mergedCloud = mergeGeometries(partGeos, false);
    partGeos.forEach((g) => g.dispose());
    if (mergedCloud) {
      const cloudCount = 20;
      const mesh = new THREE.InstancedMesh(mergedCloud, cloudMat, cloudCount);
      mesh.name = 'sky_clouds';
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;

      const items: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; speed: number }> = [];
      for (let i = 0; i < cloudCount; i++) {
        const angle = (i / cloudCount) * Math.PI * 2;
        const radius = 56 + ((i * 19) % 48);
        items.push({
          x: Math.cos(angle) * radius,
          y: 26 + ((i * 7) % 16),
          z: Math.sin(angle) * radius - 12,
          sx: 0.9 + (i % 3) * 0.4,
          sy: 0.85 + (i % 2) * 0.3,
          sz: 0.9 + ((i * 2) % 3) * 0.3,
          speed: 0.55 + (i % 4) * 0.22,
        });
      }
      this.scene.add(mesh);
      this.cloudLayers.push({ mesh, items });
    }

    // Distant floating sky-city island silhouettes merged into 1 InstancedMesh draw call
    const baseGeo = new THREE.BoxGeometry(10, 4, 9);
    const towerGeo = new THREE.BoxGeometry(3.8, 9.5, 3.8);
    towerGeo.translate(0, 6.75, 0);

    const tintPart = (geo: THREE.BufferGeometry, r: number, g: number, b: number) => {
      const count = geo.attributes.position!.count;
      const colors = new Float32Array(count * 3);
      for (let k = 0; k < count; k++) {
        colors[k * 3] = r;
        colors[k * 3 + 1] = g;
        colors[k * 3 + 2] = b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    };
    tintPart(baseGeo, 1, 1, 1);
    tintPart(towerGeo, 0.78, 0.85, 0.95);

    const mergedIsland = mergeGeometries([baseGeo, towerGeo], false);
    baseGeo.dispose();
    towerGeo.dispose();
    if (mergedIsland) {
      const islandMat = new THREE.MeshLambertMaterial({ color: 0x8fc3ef, vertexColors: true });
      const islandCount = 14;
      const islands = new THREE.InstancedMesh(mergedIsland, islandMat, islandCount);
      islands.name = 'sky_islands';
      islands.castShadow = false;
      islands.receiveShadow = false;

      const d = this.cloudDummy;
      for (let i = 0; i < islandCount; i++) {
        const angle = (i / islandCount) * Math.PI * 2 + 0.18;
        // Ring sits well outside the V4 playfield (vaults reach |x| ≈ 110).
        const dist = 140 + (i % 3) * 12;
        const ix = Math.cos(angle) * dist;
        const iz = Math.sin(angle) * dist - 14;
        const iy = -7 + (i % 4) * 3.5;
        const scaleXZ = 0.95 + (i % 4) * 0.28;
        const scaleY = 0.85 + (i % 3) * 0.35;

        d.position.set(ix, iy, iz);
        d.rotation.set(0, angle, 0);
        d.scale.set(scaleXZ, scaleY, scaleXZ);
        d.updateMatrix();
        islands.setMatrixAt(i, d.matrix);
      }
      islands.instanceMatrix.needsUpdate = true;
      this.scene.add(islands);
    }
  }

  private updateBackdrop(dt: number): void {
    const d = this.cloudDummy;
    for (const layer of this.cloudLayers) {
      for (let i = 0; i < layer.items.length; i++) {
        const c = layer.items[i]!;
        c.x += c.speed * dt;
        if (c.x > 115) c.x = -115;
        d.position.set(c.x, c.y, c.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(c.sx, c.sy, c.sz);
        d.updateMatrix();
        layer.mesh.setMatrixAt(i, d.matrix);
      }
      layer.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateCameraAngles(input: InputSnapshot, dt: number): void {
    const manualMoved =
      Math.abs(input.cameraYawDelta) > 1e-4 ||
      Math.abs(input.cameraPitchDelta) > 1e-4 ||
      Math.abs(input.cameraZoomDelta) > 1e-4;
    if (manualMoved) {
      this.manualCamIdleTimer = 0;
    } else {
      this.manualCamIdleTimer += dt;
    }

    this.camYaw += input.cameraYawDelta;
    this.camPitch = Math.max(0.15, Math.min(1.2, this.camPitch + input.cameraPitchDelta));
    this.camDistance = Math.max(7.0, Math.min(18.0, this.camDistance + input.cameraZoomDelta));

    if (
      (this.autoFollowEnabled || this.input.isTouchMode()) &&
      this.manualCamIdleTimer >= 1.5 &&
      this.playerMoving &&
      !manualMoved
    ) {
      let diff = this.playerYawTarget - this.camYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      // Strafing and backing away must not rotate the input frame under the player.
      if (Math.abs(diff) > 1.18 || Math.abs(input.moveX) > 0.15 || input.moveZ >= -0.1) return;
      const maxStep = 1.8 * dt;
      if (Math.abs(diff) <= maxStep) {
        this.camYaw = this.playerYawTarget;
      } else {
        this.camYaw += Math.sign(diff) * maxStep;
      }
    }
  }

  private updateCameraTransform(dt: number): void {
    if (this.titleMode) {
      this.camYaw = this.reduceFlashing ? -0.22 : -0.22 + Math.sin(this.visualTime * 0.078) * 0.16;
      this.camTarget.set(0, 1.8, 12);
      this.camLookAheadTarget.set(0, 0, 0);
    }
    const lerpAlpha = 1 - Math.exp(-12 * dt);
    this.camLookSmooth.lerp(this.camTarget, lerpAlpha);
    this.camLookAheadSmooth.lerp(this.camLookAheadTarget, 1 - Math.exp(-6 * dt));

    const lookPos = this.lookPosTmp.copy(this.camLookSmooth).add(this.camLookAheadSmooth);

    this.parkourBlend = THREE.MathUtils.damp(this.parkourBlend, this.parkour ? 1 : 0, 9, dt);
    const blend = this.parkourBlend;
    // A higher, shorter boom lets players judge landings without changing their orbit settings.
    lookPos.lerp(this.camLookSmooth, blend * .72);
    this.arenaBlend=THREE.MathUtils.damp(this.arenaBlend,this.arenaView?1:0,9,dt);
    // Leave room for the moving ring near the lower corners in portrait,
    // and keep the guardian's head under the timer in shallow embeds.
    const framing=THREE.MathUtils.clamp(10.9/this.camera.aspect,12.1,27);
    lookPos.y+=this.arenaBlend*(this.camera.aspect>1.4?.84:.36);
    let desiredDist = THREE.MathUtils.lerp(this.camDistance, Math.min(this.camDistance, 8.4), blend);
    desiredDist=THREE.MathUtils.lerp(desiredDist,framing,this.arenaBlend);
    if (this.pullBackTimer > 0 && !this.titleMode) {
      this.pullBackTimer = Math.max(0, this.pullBackTimer - dt);
      const t = 1 - this.pullBackTimer / this.pullBackDuration;
      desiredDist += this.pullBackExtra * Math.sin(t * Math.PI);
    }

    const sx = Math.sin(this.camYaw), sz = Math.cos(this.camYaw);
    let safeDistance = desiredDist;
    const orbitPitch = THREE.MathUtils.lerp(this.camPitch, Math.max(.62,this.camPitch), blend);
    let pitch = orbitPitch;
    if (!this.titleMode && this.staticColliders.length > 0) {
      // Anchor to the avatar near buildings. A look-ahead pivot can cross a
      // wall and send the camera through it when the player reverses.
      const clearance = (p: number) => raycastCollidersDistance(
        lookPos.x, lookPos.y, lookPos.z,
        sx * Math.cos(p), Math.sin(p), sz * Math.cos(p),
        desiredDist, this.staticColliders, 0.14
      );
      const ahead = lookPos.distanceTo(this.camTarget);
      if (ahead > 0.05 && raycastCollidersDistance(
        this.camTarget.x, this.camTarget.y, this.camTarget.z,
        (lookPos.x - this.camTarget.x) / ahead, (lookPos.y - this.camTarget.y) / ahead,
        (lookPos.z - this.camTarget.z) / ahead, ahead + 0.3, this.staticColliders
      ) < ahead + 0.3) lookPos.copy(this.camTarget);
      let hit = clearance(pitch);
      if (hit < 7.5) {
        lookPos.lerp(this.camTarget, THREE.MathUtils.smoothstep(7.5 - hit, 0, 3.5));
        hit = clearance(pitch);
      }
      // Search for a clear boom angle, then damp the correction. Keep an
      // immediate distance limit while the angle is transitioning.
      const maxPitch = 1.47;
      const liftWeight = THREE.MathUtils.smoothstep(7 - hit, 0, 3);
      while (hit < 7 && pitch < maxPitch) {
        pitch = Math.min(maxPitch, pitch + 0.09);
        hit = clearance(pitch);
      }
      const lift = (pitch - orbitPitch) * liftWeight;
      this.wallLift = THREE.MathUtils.damp(this.wallLift, lift, lift > this.wallLift ? 15 : 5, dt);
      pitch = Math.min(maxPitch, orbitPitch + this.wallLift);
      hit = clearance(pitch);
      if (hit < 2.45) {
        // Close quarters: trade distance for a steeper angle before clipping the avatar.
        lookPos.copy(this.camTarget);
        hit = clearance(pitch);
        while (hit < 2.45 && pitch < maxPitch) {
          pitch = Math.min(maxPitch, pitch + 0.045);
          hit = clearance(pitch);
        }
        this.wallLift = pitch - orbitPitch;
      }
      if (hit < desiredDist) safeDistance = Math.max(0.25, hit - 0.17);
    }
    const dirX = sx * Math.cos(pitch), dirZ = sz * Math.cos(pitch);
    const dirY = Math.sin(pitch);

    if (safeDistance < this.currentCamDistance) {
      this.currentCamDistance = safeDistance;
    } else if (safeDistance > this.currentCamDistance) {
      this.currentCamDistance = THREE.MathUtils.damp(this.currentCamDistance, safeDistance, 6.8, dt);
    }

    let camX = lookPos.x + dirX * this.currentCamDistance;
    let camY = Math.max(0.65, lookPos.y + dirY * this.currentCamDistance);
    let camZ = lookPos.z + dirZ * this.currentCamDistance;

    if (this.introSwoopActive && !this.titleMode) {
      this.introSwoopElapsed += dt;
      const rawT = Math.min(1, this.introSwoopElapsed / this.introSwoopDuration);
      // Descend toward the bank bridge without losing sight of the first relic.
      const smooth = rawT * rawT * (3 - 2 * rawT);
      camX = THREE.MathUtils.lerp(this.introSwoopFrom.x, camX, smooth);
      camY = THREE.MathUtils.lerp(this.introSwoopFrom.y, camY, smooth);
      camZ = THREE.MathUtils.lerp(this.introSwoopFrom.z, camZ, smooth);
      lookPos.x -= 14 * (1 - smooth);
      if (rawT >= 1) {
        this.introSwoopActive = false;
      }
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const frac = this.shakeTimer / this.shakeDuration;
      const mag = this.shakeIntensity * frac;
      const ox = (Math.random() - 0.5) * 2 * mag;
      const oy = (Math.random() - 0.5) * 2 * mag;
      camX += ox;
      camY += oy;
      lookPos.x += ox * 0.45;
      lookPos.y += oy * 0.45;
      if (this.shakeTimer <= 0) this.shakeIntensity = 0;
    }

    if (this.dashFovTimer > 0) {
      this.dashFovTimer = Math.max(0, this.dashFovTimer - dt);
    }
    const targetFovOffset = this.dashFovTimer > 0 && !this.titleMode ? 4.0 : 0.0;
    this.fovOffset = THREE.MathUtils.lerp(this.fovOffset, targetFovOffset, Math.min(1, 10 * dt));
    const targetFov = this.baseFov + this.fovOffset;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(lookPos);

    // Sky is rendered from the camera centre so the gradient never clips.
    this.skyDome.position.copy(this.camera.position);

    // Snap directional shadow target to texels in light space so shadows never crawl
    if (this.quality === 'high') {
      const frustumW = this.dirLight.shadow.camera.right - this.dirLight.shadow.camera.left;
      const snapped = computeTexelSnappedShadowTarget(
        this.camLookSmooth,
        this.sunOffset,
        frustumW,
        this.dirLight.shadow.mapSize.x,
        this.snappedShadowTmp
      );
      if (snapped.distanceToSquared(this.prevSnappedShadow) > 1e-8) {
        this.prevSnappedShadow.copy(snapped);
        this.dirLight.target.position.copy(snapped);
        this.dirLight.position.copy(snapped).add(this.sunOffset);
      }
    }
  }
}
