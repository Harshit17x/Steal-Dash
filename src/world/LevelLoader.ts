import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AABB } from '../core/Physics';
import type { EggTierId } from '../data/petConfig';

export interface WaypointNode {
  index: number;
  position: THREE.Vector3;
}

export interface HazardDescriptor {
  id: string;
  kind: 'laser' | 'saw' | 'spotlight' | 'crumble';
  basePosition: THREE.Vector3;
  size: THREE.Vector3;
  axis: 'x' | 'y' | 'z';
  range: number;
  speed: number;
  phase: number;
  radius: number;
  warningDuration: number;
  respawnDuration: number;
  geometry: THREE.BufferGeometry;
}

export interface GrappleNode {
  id: string;
  position: THREE.Vector3;
  range: number;
}

export interface LaunchPadNode {
  id: string;
  padId: string;
  position: THREE.Vector3;
  radius: number;
  velY: number;
  velZ: number;
}

export interface PadNode {
  id: string;
  position: THREE.Vector3;
  size: THREE.Vector3;
}

export interface BuildGroup {
  padId: string;
  root: THREE.Group;
  colliders: AABB[];
}

export interface PedestalNode {
  slotIndex: number;
  position: THREE.Vector3;
  topY: number;
  mesh: THREE.Object3D;
}

export interface InteractiveHubNode {
  id: string;
  kind: 'egg' | 'rebirth' | 'ad_2x' | 'ad_vip';
  tier?: EggTierId;
  position: THREE.Vector3;
  radius: number;
}

export interface RivalBaseNode {
  id: string;
  position: THREE.Vector3;
  isVip: boolean;
}

export interface LoadedAssets {
  paletteMaterial: THREE.MeshStandardMaterial;
  facesTexture: THREE.Texture;
  playerParts: Map<string, THREE.Mesh>;
  hatParts: Map<string, THREE.BufferGeometry>;
  wardenParts: Map<string, THREE.Mesh>;
  botParts: Map<string, THREE.BufferGeometry>;
  petGeometries: Map<string, THREE.BufferGeometry>;
  relicGeometries: Map<string, THREE.BufferGeometry>;
  level: LoadedLevel;
}

export interface LoadedLevel {
  arenaGroup: THREE.Group;
  staticColliders: AABB[];
  safeZone: AABB;
  playerSpawn: THREE.Vector3;
  pads: Map<string, PadNode>;
  builds: Map<string, BuildGroup>;
  pedestals: PedestalNode[];
  spawnsZ1: THREE.Vector3[];
  spawnsZ2: THREE.Vector3[];
  spawnsZ3: THREE.Vector3[];
  hazards: HazardDescriptor[];
  grappleNodes: GrappleNode[];
  launchPads: LaunchPadNode[];
  wardenWaypoints: THREE.Vector3[];
  botWaypoints: THREE.Vector3[];
  hubInteractables: InteractiveHubNode[];
  rivalBases: Map<string, RivalBaseNode>;
}

function parseTrailingNumber(name: string): number {
  const match = name.match(/(\d+)$/);
  return match ? Number(match[1]) : 0;
}

function normalizeGeometry(geom: THREE.BufferGeometry, worldMatrix: THREE.Matrix4): THREE.BufferGeometry {
  const nonIndexed = geom.index ? geom.toNonIndexed() : geom.clone();
  for (const attr of Object.keys(nonIndexed.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
      nonIndexed.deleteAttribute(attr);
    }
  }
  if (!nonIndexed.attributes.normal) {
    nonIndexed.computeVertexNormals();
  }
  if (!nonIndexed.attributes.uv) {
    const count = nonIndexed.attributes.position!.count;
    nonIndexed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  nonIndexed.applyMatrix4(worldMatrix);
  return nonIndexed;
}

/** Coarse arena zones along Z (hub at +Z, vault at -Z) used to chunk static geometry. */
function staticZoneOf(z: number): string {
  if (z > 15) return 'hub';
  if (z > -5) return 'z1';
  if (z > -28) return 'z2';
  return 'z3';
}

function box3ToAABB(box: THREE.Box3, enabled = true): AABB {
  return {
    minX: box.min.x,
    minY: box.min.y,
    minZ: box.min.z,
    maxX: box.max.x,
    maxY: box.max.y,
    maxZ: box.max.z,
    enabled,
  };
}

export class LevelLoader {
  private gltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader;

  constructor() {
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('./draco/');
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
  }

  dispose(): void {
    this.dracoLoader.dispose();
  }

  async loadAll(onProgress?: (pct: number) => void): Promise<LoadedAssets> {
    const textureLoader = new THREE.TextureLoader();
    const [paletteTex, facesTexture] = await Promise.all([
      textureLoader.loadAsync('./assets/textures/palette.png'),
      textureLoader.loadAsync('./assets/textures/faces.png'),
    ]);
    paletteTex.colorSpace = THREE.SRGBColorSpace;
    paletteTex.magFilter = THREE.NearestFilter;
    paletteTex.minFilter = THREE.NearestFilter;
    paletteTex.flipY = false;

    facesTexture.colorSpace = THREE.SRGBColorSpace;
    facesTexture.magFilter = THREE.NearestFilter;
    facesTexture.minFilter = THREE.NearestFilter;
    facesTexture.flipY = false;

    const paletteMaterial = new THREE.MeshStandardMaterial({
      map: paletteTex,
      roughness: 0.75,
      metalness: 0,
      dithering: true,
    });
    onProgress?.(20);

    const [arenaGltf, charsGltf, relicsGltf] = await Promise.all([
      this.loadGLB('./assets/models/arena.glb'),
      this.loadGLB('./assets/models/characters.glb'),
      this.loadGLB('./assets/models/relics.glb'),
    ]);
    onProgress?.(75);

    const level = this.parseArena(arenaGltf, paletteMaterial);
    const { playerParts, hatParts, wardenParts, botParts, petGeometries } = this.parseCharacters(
      charsGltf,
      paletteMaterial
    );
    const relicGeometries = this.parseRelics(relicsGltf);
    onProgress?.(100);

    return {
      paletteMaterial,
      facesTexture,
      playerParts,
      hatParts,
      wardenParts,
      botParts,
      petGeometries,
      relicGeometries,
      level,
    };
  }

  private loadGLB(url: string): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      this.gltfLoader.load(url, resolve, undefined, reject);
    });
  }

  private parseArena(gltf: GLTF, paletteMaterial: THREE.MeshStandardMaterial): LoadedLevel {
    const root = gltf.scene;
    root.updateMatrixWorld(true);

    const arenaGroup = new THREE.Group();
    arenaGroup.name = 'arena_root';

    // Static architecture is merged per (zone, casts-shadow) bucket instead of into
    // one giant mesh: frustum culling can then skip far zones in both the main and
    // the shadow pass, and flat floors never get drawn into the shadow map.
    const staticBuckets = new Map<string, { geoms: THREE.BufferGeometry[]; castShadow: boolean }>();
    const addStatic = (o: THREE.Mesh, bounds: THREE.Box3) => {
      const height = bounds.max.y - bounds.min.y;
      const isFlat = height < 0.2 || o.name.endsWith('_floor');
      const zone = staticZoneOf((bounds.min.z + bounds.max.z) * 0.5);
      // Flat pieces never cast and are nearly always on screen: one draw call for all of them.
      const key = isFlat ? 'flat' : `${zone}_solid`;
      let bucket = staticBuckets.get(key);
      if (!bucket) {
        bucket = { geoms: [], castShadow: !isFlat };
        staticBuckets.set(key, bucket);
      }
      bucket.geoms.push(normalizeGeometry(o.geometry, o.matrixWorld));
    };
    const staticColliders: AABB[] = [];
    const pads = new Map<string, PadNode>();
    const buildGeoms = new Map<string, { geoms: THREE.BufferGeometry[]; colliders: AABB[] }>();
    const builds = new Map<string, BuildGroup>();
    const pedestals: PedestalNode[] = [];
    const spawnsZ1: THREE.Vector3[] = [];
    const spawnsZ2: THREE.Vector3[] = [];
    const spawnsZ3: THREE.Vector3[] = [];
    const hazards: HazardDescriptor[] = [];
    const grappleNodes: GrappleNode[] = [];
    const launchPads: LaunchPadNode[] = [];
    const wardenWps: WaypointNode[] = [];
    const botWps: WaypointNode[] = [];
    const hubInteractables: InteractiveHubNode[] = [];
    const rivalBases = new Map<string, RivalBaseNode>();

    let playerSpawn = new THREE.Vector3(0, 0.8, 22.8);
    let safeZone: AABB = { minX: -26, minY: -2, minZ: 16, maxX: 26, maxY: 14, maxZ: 49 };

    const worldPos = new THREE.Vector3();
    const box = new THREE.Box3();
    const size = new THREE.Vector3();

    root.traverse((obj) => {
      if (obj === root) return;
      const name = obj.name;
      if (!name) return;
      obj.getWorldPosition(worldPos);
      const ud = (obj.userData ?? {}) as Record<string, unknown>;

      if (name === 'spawn_player') {
        playerSpawn = worldPos.clone();
        return;
      }

      if (name === 'hub_safe_zone') {
        const hx = Number(ud.halfX ?? 26);
        const hy = Number(ud.halfY ?? 10);
        const hz = Number(ud.halfZ ?? 16.5);
        safeZone = {
          minX: worldPos.x - hx,
          minY: worldPos.y - hy,
          minZ: worldPos.z - hz,
          maxX: worldPos.x + hx,
          maxY: worldPos.y + hy,
          maxZ: worldPos.z + hz,
        };
        return;
      }

      if (name.startsWith('warden_wp_')) {
        wardenWps.push({ index: parseTrailingNumber(name), position: worldPos.clone() });
        return;
      }

      if (name.startsWith('bot_wp_')) {
        botWps.push({ index: parseTrailingNumber(name), position: worldPos.clone() });
        return;
      }

      if (name.startsWith('spawn_z1_')) {
        spawnsZ1.push(worldPos.clone());
        return;
      }
      if (name.startsWith('spawn_z2_') || name.startsWith('z2_')) {
        spawnsZ2.push(worldPos.clone());
        return;
      }
      if (name.startsWith('spawn_z3_') || name.startsWith('z3_')) {
        spawnsZ3.push(worldPos.clone());
        return;
      }

      if (name.startsWith('launch_')) {
        launchPads.push({
          id: name,
          padId: String(ud.padId ?? 'pad_launch'),
          position: worldPos.clone(),
          radius: Number(ud.radius ?? 1.4),
          velY: Number(ud.velY ?? 16.5),
          velZ: Number(ud.velZ ?? -18.5),
        });
        return;
      }

      if (!(obj instanceof THREE.Mesh)) return;

      box.setFromObject(obj);
      box.getSize(size);

      if (name.startsWith('col_wall_')) {
        staticColliders.push(box3ToAABB(box));
        addStatic(obj, box);
        return;
      }

      if (name.startsWith('deco_') || name.startsWith('rival_base_')) {
        if (name.startsWith('rival_base_') && !name.includes('_pillar_')) {
          rivalBases.set(name, {
            id: name,
            position: worldPos.clone(),
            isVip: Boolean(ud.isVip) || name === 'rival_base_vip',
          });
        }
        addStatic(obj, box);
        return;
      }

      if (name.startsWith('pad_')) {
        pads.set(name, {
          id: name,
          position: worldPos.clone(),
          size: size.clone(),
        });
        return;
      }

      if (name.startsWith('build_')) {
        const buildId = String(ud.buildId ?? `pad_${name.replace(/^build_/, '').split('_')[0]}`);
        let entry = buildGeoms.get(buildId);
        if (!entry) {
          entry = { geoms: [], colliders: [] };
          buildGeoms.set(buildId, entry);
        }
        entry.geoms.push(normalizeGeometry(obj.geometry, obj.matrixWorld));
        if (ud.isCollider) {
          entry.colliders.push(box3ToAABB(box, false));
        }
        return;
      }

      if (name.startsWith('pedestal_')) {
        const slotIndex = typeof ud.slotIndex === 'number' ? ud.slotIndex : parseTrailingNumber(name) - 1;
        obj.material = paletteMaterial;
        obj.receiveShadow = true;
        obj.castShadow = true;
        arenaGroup.add(obj.clone());
        pedestals.push({
          slotIndex,
          position: worldPos.clone(),
          topY: box.max.y,
          mesh: obj,
        });
        return;
      }

      if (name.startsWith('egg_') || name === 'rebirth_portal' || name === 'ad_booth_2x' || name === 'ad_booth_vip') {
        addStatic(obj, box);
        if (name.startsWith('egg_')) {
          const tier = (ud.tier as EggTierId | undefined) ?? (name.replace('egg_', '') as EggTierId);
          hubInteractables.push({
            id: name,
            kind: 'egg',
            tier,
            position: worldPos.clone(),
            radius: 2.2,
          });
        } else if (name === 'rebirth_portal') {
          hubInteractables.push({
            id: name,
            kind: 'rebirth',
            position: worldPos.clone(),
            radius: 2.5,
          });
        } else if (name === 'ad_booth_2x') {
          hubInteractables.push({
            id: name,
            kind: 'ad_2x',
            position: worldPos.clone(),
            radius: 2.2,
          });
        } else {
          hubInteractables.push({
            id: name,
            kind: 'ad_vip',
            position: worldPos.clone(),
            radius: 2.2,
          });
        }
        return;
      }

      if (name.startsWith('grapple_')) {
        addStatic(obj, box);
        grappleNodes.push({
          id: name,
          position: worldPos.clone(),
          range: Number(ud.grappleRange ?? 18.0),
        });
        return;
      }

      if (
        name.startsWith('laser_move_') ||
        name.startsWith('saw_roll_') ||
        name.startsWith('spotlight_') ||
        name.startsWith('tile_crumble_')
      ) {
        const kind: HazardDescriptor['kind'] = name.startsWith('laser_move_')
          ? 'laser'
          : name.startsWith('saw_roll_')
            ? 'saw'
            : name.startsWith('spotlight_')
              ? 'spotlight'
              : 'crumble';
        const geom = obj.geometry.clone();
        // Keep local geometry centered at origin; HazardManager places instances/meshes at world pos
        hazards.push({
          id: name,
          kind,
          basePosition: worldPos.clone(),
          size: size.clone(),
          axis: (ud.axis as 'x' | 'y' | 'z') ?? 'x',
          range: Number(ud.range ?? 4.0),
          speed: Number(ud.speed ?? 1.8),
          phase: Number(ud.phase ?? 0),
          radius: Number(ud.radius ?? Math.max(size.x, size.z) * 0.5),
          warningDuration: Number(ud.warningDuration ?? 0.65),
          respawnDuration: Number(ud.respawnDuration ?? 2.4),
          geometry: geom,
        });
      }
    });

    // Merge all static arena architecture into 1 draw call
    for (const [key, bucket] of staticBuckets.entries()) {
      const merged = mergeGeometries(bucket.geoms, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const staticMesh = new THREE.Mesh(merged, paletteMaterial);
      staticMesh.name = `arena_static_${key}`;
      staticMesh.receiveShadow = true;
      staticMesh.castShadow = bucket.castShadow;
      arenaGroup.add(staticMesh);
    }

    // Merge each build group into 1 draw call anchored at its bounding center for bouncy scale-in
    for (const [padId, data] of buildGeoms.entries()) {
      const merged = mergeGeometries(data.geoms, false);
      if (!merged) continue;
      merged.computeBoundingBox();
      const center = new THREE.Vector3();
      merged.boundingBox!.getCenter(center);
      // Pivot at bottom center so scale-in grows upward naturally
      const bottomCenter = new THREE.Vector3(center.x, merged.boundingBox!.min.y, center.z);
      merged.translate(-bottomCenter.x, -bottomCenter.y, -bottomCenter.z);

      const group = new THREE.Group();
      group.name = `build_group_${padId}`;
      group.position.copy(bottomCenter);
      group.scale.set(0.001, 0.001, 0.001);
      group.visible = false;

      const mesh = new THREE.Mesh(merged, paletteMaterial);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      arenaGroup.add(group);

      staticColliders.push(...data.colliders);
      builds.set(padId, {
        padId,
        root: group,
        colliders: data.colliders,
      });
    }

    // Sync pedestal meshes in arenaGroup with pedestal descriptors
    const addedPedestals: PedestalNode[] = [];
    for (const p of pedestals.sort((a, b) => a.slotIndex - b.slotIndex)) {
      const match = arenaGroup.children.find((c) => c.name === `pedestal_${p.slotIndex + 1}`) ?? p.mesh;
      addedPedestals.push({
        ...p,
        mesh: match,
      });
    }

    wardenWps.sort((a, b) => a.index - b.index);
    botWps.sort((a, b) => a.index - b.index);

    return {
      arenaGroup,
      staticColliders,
      safeZone,
      playerSpawn,
      pads,
      builds,
      pedestals: addedPedestals,
      spawnsZ1,
      spawnsZ2,
      spawnsZ3,
      hazards,
      grappleNodes,
      launchPads,
      wardenWaypoints: wardenWps.map((w) => w.position),
      botWaypoints: botWps.map((w) => w.position),
      hubInteractables,
      rivalBases,
    };
  }

  private parseCharacters(
    gltf: GLTF,
    paletteMaterial: THREE.MeshStandardMaterial
  ): {
    playerParts: Map<string, THREE.Mesh>;
    hatParts: Map<string, THREE.BufferGeometry>;
    wardenParts: Map<string, THREE.Mesh>;
    botParts: Map<string, THREE.BufferGeometry>;
    petGeometries: Map<string, THREE.BufferGeometry>;
  } {
    const playerParts = new Map<string, THREE.Mesh>();
    const hatParts = new Map<string, THREE.BufferGeometry>();
    const wardenParts = new Map<string, THREE.Mesh>();
    const botParts = new Map<string, THREE.BufferGeometry>();
    const petGeometries = new Map<string, THREE.BufferGeometry>();

    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const name = obj.name;
      if (name.startsWith('player_')) {
        const clone = new THREE.Mesh(obj.geometry.clone(), paletteMaterial);
        clone.position.copy(obj.position);
        clone.castShadow = true;
        clone.name = name;
        playerParts.set(name, clone);
      } else if (name.startsWith('hat_')) {
        hatParts.set(name, obj.geometry.clone());
      } else if (name.startsWith('warden_')) {
        const clone = new THREE.Mesh(obj.geometry.clone(), paletteMaterial);
        clone.position.copy(obj.position);
        clone.castShadow = true;
        clone.name = name;
        wardenParts.set(name, clone);
      } else if (name.startsWith('bot_')) {
        botParts.set(name, obj.geometry.clone());
      } else if (name.startsWith('pet_')) {
        petGeometries.set(name, obj.geometry.clone());
      }
    });

    return { playerParts, hatParts, wardenParts, botParts, petGeometries };
  }

  private parseRelics(gltf: GLTF): Map<string, THREE.BufferGeometry> {
    const map = new Map<string, THREE.BufferGeometry>();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.name.startsWith('relic_')) {
        map.set(obj.name, obj.geometry.clone());
      }
    });
    return map;
  }
}
