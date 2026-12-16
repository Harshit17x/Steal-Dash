import * as THREE from 'three';
import type { AABB } from '../../core/Physics';

export const GOLD = 0xffb62b;
export const CREAM = 0xfff1d8;
export const WHITE = 0xfffdf5;
export const AQUA = 0x1ee8fa;
export const TAU = Math.PI * 2;

export function solid(x: number, z: number, w: number, d: number, height: number, bottom = 0): AABB {
  return { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: bottom, maxY: height, enabled: true };
}

// Build one indexed, vertex-coloured mesh per district or moving part.
// Reuse unit shapes instead of allocating a geometry and material per detail.
const cube = new THREE.BoxGeometry();
const stone = new THREE.DodecahedronGeometry(1);
const rounded = new THREE.SphereGeometry(1, 12, 8);
const shell = new THREE.SphereGeometry(1, 24, 18);
const shellPositions = shell.getAttribute('position');
// Keep the base broad and taper the crown. Each egg uses this same unit profile.
for (let i = 0; i < shellPositions.count; i++) {
  const radius = 1 - shellPositions.getY(i) * 0.22;
  shellPositions.setX(i, shellPositions.getX(i) * radius);
  shellPositions.setZ(i, shellPositions.getZ(i) * radius);
}
shell.computeVertexNormals();
// A folded, tapered palm leaf with ridge and drooping tip.
const frond = new THREE.BufferGeometry();
frond.setAttribute('position', new THREE.Float32BufferAttribute([
  0,0,0, -0.61,0.55,1.37, 0,0.89,1.47, 0.61,0.55,1.37,
  -0.46,0.03,2.58, 0,0.39,2.55, 0.46,0.03,2.58, 0,-0.92,3.57,
], 3));
const faces = [0,1,2, 0,2,3, 1,4,5, 1,5,2, 2,5,6, 2,6,3, 4,7,5, 5,7,6];
frond.setIndex([...faces, ...faces.reverse()]);
const leafShape = frond.toNonIndexed();
leafShape.computeVertexNormals();
const cylinders = new Map<string, THREE.CylinderGeometry>();
const color = new THREE.Color();
const vertex = new THREE.Vector3();
const rotation = new THREE.Euler();
const matrix = new THREE.Matrix4();
const normal = new THREE.Matrix3();

// Clear only the scenery between the lens and the avatar, including palm
// leaves and overhanging eaves. No transparency sorting or extra draw pass.
export const sceneryFocus = new THREE.Vector4();

export function cameraCutaway(material: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.islandFocus = { value: sceneryFocus };
    shader.fragmentShader = 'uniform vec4 islandFocus;\n' + shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>', `
      #include <clipping_planes_fragment>
      if (islandFocus.w > 0.5) {
        vec3 focus = -(viewMatrix * vec4(islandFocus.xyz,1.0)).xyz;
        // vViewPosition points back to the lens. Convert its vertical
        // component to world space so pavement and bridge decks stay intact.
        float worldY = cameraPosition.y - dot(vViewPosition, viewMatrix[1].xyz);
        if (worldY > max(0.16, islandFocus.y - 1.0) &&
            vViewPosition.z < focus.z - 0.55 && vViewPosition.z > 0.0) {
          vec2 delta = vViewPosition.xy * (focus.z / vViewPosition.z) - focus.xy;
          // Feather the hole in nearby canopies and roof edges with a
          // screen-space stipple. Keep the avatar and feet unobscured.
          float radius = length(delta * vec2(0.62, 0.54));
          float threshold = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
          // A leaf almost touching the lens can cover the entire side of
          // the screen. Fade out that foreground even outside the cutaway.
          float nearFade = min(1.6, 0.18 * focus.z);
          if (radius < 1.0 + 0.46 * threshold ||
              vViewPosition.z < nearFade * (0.8 + 0.6 * threshold)) discard;
        }
      }`
    );
  };
}

class Batch {
  points: number[] = [];
  normals: number[] = [];
  colors: number[] = [];
  indices: number[] = [];
}

export class Scenery {
  constructor(private batch = new Batch(), private frame = new THREE.Matrix4()) {}

  at(x: number, y: number, z: number, yaw = 0, scale = 1): Scenery {
    const local = new THREE.Matrix4().makeRotationY(yaw).scale(vertex.setScalar(scale)).setPosition(x, y, z);
    return new Scenery(this.batch, local.premultiply(this.frame));
  }

  private stamp(g: THREE.BufferGeometry, tint: number, x: number, y: number, z: number,
    w: number, h: number, d: number, pitch = 0, yaw = 0, roll = 0): void {
    matrix.makeRotationFromEuler(rotation.set(pitch, yaw, roll, 'YXZ'));
    matrix.scale(vertex.set(w, h, d)).setPosition(x, y, z).premultiply(this.frame);
    normal.getNormalMatrix(matrix);
    const { points, normals, colors, indices } = this.batch;
    const offset = points.length / 3;
    const pos = g.getAttribute('position'), n = g.getAttribute('normal');
    color.setHex(tint);
    for (let i = 0; i < pos.count; i++) {
      vertex.fromBufferAttribute(pos, i);
      const light = 1.16 + Math.min(0.5, Math.max(-0.5, vertex.y)) * 0.48;
      vertex.applyMatrix4(matrix);
      points.push(vertex.x, vertex.y, vertex.z);
      vertex.fromBufferAttribute(n, i).applyNormalMatrix(normal);
      normals.push(vertex.x, vertex.y, vertex.z);
      colors.push(color.r * light, color.g * light, color.b * light);
    }
    const index = g.index;
    for (let i = 0; i < (index?.count ?? pos.count); i++) indices.push(offset + (index ? index.getX(i) : i));
  }

  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, pitch = 0, roll = 0): void {
    this.stamp(cube, c, x, y, z, w, h, d, pitch, yaw, roll);
  }

  rock(c: number, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, roll = 0): void {
    this.stamp(stone, c, x, y, z, w, h, d, 0, yaw, roll);
  }

  oval(c: number, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, roll = 0): void {
    this.stamp(rounded, c, x, y, z, w, h, d, 0, yaw, roll);
  }

  egg(c: number): void {
    this.stamp(shell, c, 0, 0, 0, 0.89, 1.18, 0.89);
  }

  drum(c: number, x: number, y: number, z: number, radius: number, h: number, sides = 12, topRatio = 1, pitch = 0, roll = 0): void {
    const key = sides + ':' + topRatio;
    let shape = cylinders.get(key);
    if (!shape) {
      shape = new THREE.CylinderGeometry(topRatio, 1, 1, sides);
      cylinders.set(key, shape);
    }
    this.stamp(shape, c, x, y, z, radius, h, radius, pitch, 0, roll);
  }

  disc(c: number, x: number, y: number, z: number, radius: number, depth: number, sides = 24): void {
    this.drum(c, x, y, z, radius, depth, sides, 1, Math.PI / 2);
  }

  leaf(c: number, y: number, pitch: number): void {
    this.stamp(leafShape, c, 0, y, 0, 1, 1, 1, pitch);
  }

  gem(x: number, y: number, z: number, r: number, tint: number, cap: number): void {
    this.drum(tint, x, y - r * 0.45, z, r, r * 0.92, 8, 0, Math.PI);
    this.drum(cap, x, y + r * 0.2, z, r, r * 0.4, 8, 0.62);
    this.drum(WHITE, x, y + r * 0.41, z, r * 0.54, r * 0.025, 8);
  }

  mesh(name: string, shadow = true): THREE.Mesh {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(this.batch.points, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(this.batch.normals, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(this.batch.colors, 3));
    geom.setIndex(this.batch.indices);
    geom.computeBoundingSphere();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x151021 });
    if (shadow) cameraCutaway(mat);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.castShadow = shadow;
    return mesh;
  }
}

// Alternating bands of engraved tiles. Seams are inset into the paving colour.
export function paving(s: Scenery, x: number, z: number, w: number, d: number, base: number, tile: number, step = 3): void {
  s.box(base, x, -0.58, z, w, 1.12, d);
  const nx = Math.round(w / step), nz = Math.round(d / step);
  const tw = w / nx, td = d / nz;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const tone = (i * 7 + j * 11) % 5 === 0 ? new THREE.Color(tile).multiplyScalar(0.945).getHex() : tile;
      s.box(tone, x - w / 2 + (i + 0.5) * tw, -0.021, z - d / 2 + (j + 0.5) * td, tw - 0.024, 0.042, td - 0.024);
    }
  }
}

export function palm(s: Scenery, x: number, z: number, scale = 1): void {
  const tree = s.at(x, 0, z, x + z, scale);
  tree.drum(CREAM, 0, 0.21, 0, 1.67, 0.42, 10);
  tree.drum(0x6ac840, 0, 0.45, 0, 1.49, 0.14, 10);
  for (let i = 0; i < 7; i++) {
    const t = tree.at(0, 0, 0, TAU * i / 7);
    tree.drum(i % 2 ? 0xa55932 : 0xbe7039, 0, 0.83 + i * 0.64, 0, 0.37 - i * 0.02, 0.67, 7, 0.79);
    t.rock(0x40ac48, 0, 0.64, 1, 0.65, 0.42, 0.51);
    t.rock(i % 2 ? 0xff588b : 0xffc629, 0, 0.96, 1, 0.23, 0.2, 0.22);
    const leaf = i % 2 ? 0x59c523 : 0x23a957;
    t.leaf(leaf, 5.1, i % 2 ? -0.06 : 0.12);
    t.at(0, 5.15, 0, 0.41, 0.82).leaf(i % 2 ? 0x92da25 : 0x61d037, 0, -0.48);
  }
  tree.rock(0x98de29, 0, 5.28, 0, 0.84, 0.96, 0.84);
}

export function railing(s: Scenery, length: number, trim = GOLD, base = CREAM): void {
  s.box(base, 0, 0.35, 0, length, 0.7, 0.48);
  s.box(trim, 0, 0.79, 0, length, 0.18, 0.54);
  const count = Math.ceil(length / 5);
  for (let i = 0; i <= count; i++) {
    const x = length * (i / count - 0.5);
    s.box(base, x, 0.62, 0, 0.7, 1.24, 0.7);
    s.box(trim, x, 1.25, 0, 0.75, 0.22, 0.75);
    s.box(WHITE, x, 1.41, 0, 0.49, 0.13, 0.49);
  }
}

export function shore(s: Scenery, length: number): void {
  for (let i = 0; i < length; i += 2.8) {
    const h = 1.35 + Math.sin(i * 2) * 0.52;
    // Keep the tallest rocks below the promenade tiles, even at bridge ends.
    s.rock(i % 5 > 2 ? 0x5e5468 : 0x847183, i - length / 2, -h - 0.02, 0, 2.25, h, 1.46, i);
    s.rock(0x76f5ed, i - length / 2, -1.53, 0.82, 2.46, 0.18, 1.67, i);
  }
}
