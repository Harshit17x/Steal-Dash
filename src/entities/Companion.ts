import * as THREE from 'three';
import { AQUA, CREAM, GOLD, Scenery, WHITE } from '../world/islands/Scenery';
import { PET_BY_ID, type PetVariant } from '../data/petConfig';

// One shared geometry per species and finish. The player gets articulated
// wings or a tail, while distant rival companions use a single merged mesh.
const models = new Map<string, THREE.Mesh>();
const ink = 0x142044, pink = 0xff748d;

function head(s: Scenery, coat: number, trim: number, pet: string) {
  const dog = pet === 'blocky_pup', cat = pet === 'mint_kitty' || pet === 'sun_lynx', bird = pet === 'cyber_falcon' || pet === 'lunar_owl';
  s.oval(coat, 0, 0, 0, 0.485, 0.42, 0.428);
  if (pet === 'sun_lynx') {
    s.drum(GOLD, 0, .32, -.21, .21, .09, 10);
    for (const i of [-1, 0, 1]) s.gem(i * .153, .42, -.235, i ? .09 : .145, GOLD, 0xff4941);
  }
  if (pet === 'lunar_owl') {
    for (const side of [-1, 1]) {
      s.oval(coat, side * .31, .31, .03, .095, .24, .085, 0, -side * .58);
      s.oval(GOLD, side * .185, 0, -.384, .18, .185, .059);
      s.oval(CREAM, side * .185, 0, -.397, .15, .159, .057);
    }
  }
  if (pet === 'cyber_falcon') for (let i = -1; i <= 1; i++) {
    s.oval(i ? coat : GOLD, i * 0.1, 0.39, 0.13, 0.07, i ? 0.14 : 0.21, 0.11, 0, -i * 0.42);
  }
  if (pet === 'void_wyrm') s.gem(0, 0.35, -0.27, 0.15, AQUA, WHITE);
  s.oval(CREAM, 0, -0.08, -0.26, 0.39, 0.29, 0.195);
  for (const side of [-1, 1]) {
    const x = side * 0.185;
    if (dog) {
      s.oval(trim, side * 0.43, 0.07, 0, 0.166, 0.33, 0.22, 0, side * 0.42);
      s.oval(trim, x, 0, -0.345, 0.135, 0.162, 0.068);
    } else if (bird) {
      s.oval(trim, x, 0.173, -0.31, 0.225, 0.085, 0.1, 0, side * 0.33);
    } else {
      s.drum(trim, side * 0.26, 0.365, 0, 0.203, 0.48, cat ? 4 : 6, 0, 0, -side * 0.38);
      s.drum(cat ? pink : pet === 'void_wyrm' ? AQUA : GOLD, side * 0.26, 0.39, -0.079, 0.15, 0.35, 4, 0, 0, -side * 0.38);
    }
    s.oval(ink, x, 0, -0.403, 0.085, 0.116, 0.071);
    s.oval(WHITE, x - 0.02, 0.043, -0.469, 0.029, 0.034, 0.02);
    s.oval(WHITE, x + 0.032, -0.046, -0.461, 0.014, 0.014, 0.01);
    s.oval(pink, side * 0.29, -0.114, -0.37, 0.061, 0.034, 0.021);
    if (cat) for (const y of [-0.11, -0.16]) s.box(ink, side * 0.35, y, -0.38, 0.19, 0.015, 0.02);
  }
  if (bird) s.drum(GOLD, 0, -0.102, -0.465, 0.134, 0.32, 5, 0, -1.91);
  else {
    s.oval(WHITE, 0, -0.139, -0.42, 0.17, 0.125, 0.114);
    s.oval(cat ? pink : ink, 0, -0.08, -0.523, 0.082, 0.053, 0.043);
    s.oval(pink, 0, -0.235, -0.479, 0.057, 0.066, 0.036);
  }
}

function attachment(s: Scenery, wing: boolean, tint: number, trim: number, pet: string) {
  if (wing && pet !== 'cyber_falcon' && pet !== 'lunar_owl') {
    // Arched dragon wings with scalloped membranes and horn tips.
    for (let i = 0; i < 4; i++) {
      const length = 0.29 - i * 0.038;
      s.oval(i % 2 ? trim : tint, 0.23 + i * 0.147, 0.07 + 0.094 * i, 0.15, 0.14, length, 0.083, 0, 0.23);
    }
    s.oval(trim, 0.48, 0.35, 0.15, 0.46, 0.061, 0.097, 0, 0.43);
    s.drum(GOLD, 0.86, 0.54, 0.15, 0.072, 0.22, 5, 0, 0, -1.14);
  } else if (wing) {
    for (let i = 0; i < 4; i++) {
      s.oval(i % 2 ? tint : trim, 0.25 + i * 0.08, 0.06 * i, 0.16 - i * 0.108,
        0.35 + i * 0.028, 0.072, 0.132, 0, 0.28);
    }
  } else if (pet === 'mint_kitty' || pet === 'sun_lynx') {
    for (let i = 0; i < 8; i++) {
      const angle = i * 0.45;
      s.oval(i > 5 ? CREAM : tint, 0, 0.3 - 0.28 * Math.cos(angle), 0.14 + 0.25 * Math.sin(angle), 0.08, 0.094, 0.088);
    }
  } else {
    s.oval(trim, 0, 0.12, 0.15, 0.13, 0.16, 0.27);
    s.oval(tint, 0, 0.27, 0.31, 0.15, 0.21, 0.14);
    s.oval(CREAM, 0, 0.43, 0.29, 0.133, 0.11, 0.14);
  }
}

export function companion(pet: string, variant: PetVariant = 'normal', articulated = true): THREE.Mesh {
  const id = [pet, variant, articulated].join('-');
  const cached = models.get(id);
  if (cached) return cached.clone();
  const s = new Scenery();
  const accent = PET_BY_ID[pet]?.accentColor ?? '#43bfff';
  const tint = variant === 'golden' ? 0xffc22b : variant === 'diamond' ? 0x82f5ff :
    variant === 'rainbow' ? 0xff47bf : new THREE.Color(accent).getHex();
  const trim = variant === 'golden' ? 0xb35209 : variant === 'diamond' ? 0x226cff :
    variant === 'rainbow' ? AQUA : pet === 'blocky_pup' ? 0x873b22 : 0x332767;
  const wing = ['lunar_owl','cyber_falcon','ember_drake','void_wyrm','glitch_hydra'].includes(pet);
  const drone = pet === 'spark_drone';
  if (drone) {
    s.oval(ink, 0, 0, 0, 0.44, 0.4, 0.42);
    s.drum(tint, 0, 0, 0, 0.48, 0.1, 14);
    for (const side of [-1, 1]) {
      s.disc(AQUA, side * 0.131, 0, -0.409, 0.075, 0.12);
      s.box(WHITE, side * 0.45, 0.07, 0, 0.5, 0.11, 0.14);
      s.drum(trim, side * 0.67, 0.134, 0, 0.24, 0.087);
      s.drum(tint, side * 0.67, 0.187, 0, 0.19, 0.04);
    }
  } else {
    s.oval(tint, 0, 0, 0.1, 0.345, 0.325, 0.475);
    s.oval(CREAM, 0, -0.112, -0.09, 0.258, 0.217, 0.28);
    if (wing && pet !== 'cyber_falcon' && pet !== 'lunar_owl') {
      for (let i = 0; i < 4; i++) {
        const r = 0.19 - i * 0.034;
        s.oval(i === 3 ? GOLD : tint, 0, 0.014 * i * i, 0.43 + i * 0.135, r, r, r * 1.3);
        s.drum(trim, 0, r + 0.014 * i * i, 0.43 + i * 0.135, 0.063, 0.184, 5, 0, 0.34);
      }
    }
    for (const side of [-1, 1]) for (const z of [-0.13, 0.31]) {
      s.oval(wing ? GOLD : CREAM, side * 0.192, -0.267, z, 0.138, 0.134, 0.166);
    }
    s.drum(trim, 0, 0.075, -0.12, 0.37, 0.141);
    s.gem(0, 0.01, -0.482, 0.092, GOLD, WHITE);
    head(s.at(0, 0.38, -0.245), tint, trim, pet);
    if (pet === 'glitch_hydra') for (const side of [-1, 1]) {
      head(s.at(0.46 * side, 0.34, 0.15, -0.4 * side, 0.66), trim, tint, pet);
    }
    if (variant !== 'normal') s.gem(0, 0.86, -0.27, 0.146, tint, WHITE);
    if (!articulated) {
      if (wing) for (const sign of [-1, 1]) attachment(s.at(0.198 * sign, 0, 0, sign < 0 ? Math.PI : 0), true, tint, trim, pet);
      else attachment(s.at(0, 0, 0.38), false, tint, trim, pet);
    }
  }
  const model = s.mesh(id, false);
  model.castShadow = true;
  if (articulated && !drone) {
    const part = new Scenery();
    attachment(part, wing, tint, trim, pet);
    const right = part.mesh(wing ? 'wing' : 'tail', false);
    right.position.set(wing ? 0.2 : 0, 0, wing ? 0.05 : 0.37);
    model.add(right);
    if (wing) {
      const left = right.clone();
      left.scale.x = -1;
      left.position.x *= -1;
      model.add(left);
    }
  }
  models.set(id, model);
  return model.clone();
}

export function animateCompanion(model: THREE.Mesh, seconds: number, sitting: boolean) {
  for (const child of model.children) {
    if (child.name === 'tail') child.rotation.y = Math.sin(seconds * (sitting ? 6 : 13)) * 0.75;
    if (child.name === 'wing') child.rotation.z = Math.sign(child.scale.x) * (Math.sin(seconds * 9) * 0.53 + 0.13);
  }
  if (model.name.includes('-rainbow-')) {
    (model.material as THREE.MeshLambertMaterial).color.setHSL(seconds * 0.27 % 1, 0.96, 0.8);
  }
}
