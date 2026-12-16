import * as THREE from 'three';
import type { LoadedLevel } from '../LevelLoader';
import { AQUA, CREAM, GOLD, Scenery, solid, WHITE } from './Scenery';

// Preserve the player's existing tycoon pads, second floor and permanent tower footprint.
// Front-row gardens open south onto the waterfront. The other four face the fountain.
export const HOMES = [
  { id: 'rival_base_1', x: -27, z: -3, style: 'beach', tint: 0xffae25 },
  { id: 'rival_base_2', x: -10.8, z: -3, style: 'villa', tint: 0x259bff },
  { id: 'rival_base_3', x: 14, z: -3, style: 'mission', tint: 0xfb6444 },
  { id: 'rival_base_vip', x: 36, z: -3, style: 'palace', tint: GOLD },
  { id: 'rival_base_4', x: -30, z: 49, style: 'cottage', tint: 0xff3f44 },
  { id: 'player', x: 0, z: 52.5, style: 'cottage', tint: 0x10d5bc },
  { id: 'rival_base_5', x: 24, z: 49, style: 'cottage', tint: 0x2983f5 },
  { id: 'rival_base_6', x: 43, z: 49, style: 'villa', tint: 0x17c7e6 },
] as const;

const timber = 0x87482d;
const glass = 0x46ceeb;

function windowPane(s: Scenery, x: number, y: number, z: number, w: number, h: number, warm = false): void {
  s.box(0x334e65, x, y, z, w + 0.22, h + 0.22, 0.16);
  s.box(warm ? 0xffd355 : glass, x, y, z + 0.1, w, h, 0.1);
  s.box(warm ? 0xfff5b3 : 0x8cf5ff, x, y + h * 0.32, z + 0.16, w, h * 0.35, 0.03);
  s.box(WHITE, x, y, z + 0.2, 0.085, h, 0.08);
  s.box(WHITE, x, y - h / 2 - 0.1, z + 0.15, w + 0.45, 0.21, 0.41);
}

function door(s: Scenery, z: number): void {
  s.box(timber, 0, 1.7, z, 2.02, 3.25, 0.32);
  s.box(0xd98947, 0, 1.58, z + 0.18, 1.64, 2.95, 0.13);
  s.box(0x884722, 0, 1, z + 0.25, 1.24, 1.2, 0.09);
  s.disc(GOLD, 0, 2.35, z + 0.26, 0.48, 0.12);
  s.disc(0xafffff, 0, 2.35, z + 0.34, 0.37, 0.08);
  s.rock(GOLD, 0.55, 1.6, z + 0.38, 0.13, 0.13, 0.13);
  s.box(CREAM, 0, 0.11, z + 0.56, 2.7, 0.22, 1);
}

function cottage(s: Scenery, roof: number, style: string): void {
  const beach = style === 'beach', mission = style === 'mission';
  const wall = beach ? 0xe59542 : mission ? 0xffd199 : CREAM;
  s.box(wall, 0, 2.1, 0, 8.6, 4.2, 6.2);
  s.box(beach ? timber : WHITE, 0, 0.4, 0, 8.85, 0.58, 6.36);
  for (const sign of [-1, 1]) {
    const f = s.at(0, 0, 0, sign === 1 ? 0 : Math.PI);
    for (const side of [-1, 1]) {
      windowPane(f, side * 2.66, 2.28, 3.12, 1.6, 1.76, mission);
      f.box(beach ? timber : WHITE, side * 4.13, 2.2, 3.12, 0.36, 4.42, 0.38);
      f.box(timber, side * 2.66, 1.16, 3.46, 1.76, 0.36, 0.52);
      f.rock(0x53b535, side * 2.66, 1.43, 3.55, 1.03, 0.31, 0.38);
    }
    const end = s.at(0, 0, 0, sign * Math.PI / 2);
    windowPane(end, 0, 2.2, 4.31, 2.2, 1.9);
    s.box(WHITE, sign * 2.33, 5.32, 0, 5.59, 0.45, 7.3, 0, 0, -sign * 0.51);
    s.box(roof, sign * 2.33, 5.65, 0, 5.58, 0.44, 7.36, 0, 0, -sign * 0.51);
    for (let i = -5; i <= 5; i++) {
      s.box(roof, sign * 2.33, 5.88, i * 0.68, 5.58, 0.17, 0.17, 0, 0, -sign * 0.51);
    }
    // Planked gables on both ends.
    for (let i = 0; i < 9; i++) f.box(wall, 0, 4.25 + i * 0.26, 3.04, 8.25 - i * 0.92, 0.29, 0.24);
    f.disc(timber, 0, 4.93, 3.2, 0.65, 0.14);
    f.disc(glass, 0, 4.93, 3.31, 0.48, 0.12);
  }
  door(s, 3.12);
  if (beach) {
    for (const side of [-1, 1]) {
      for (const x of [1.4, 4.05]) s.box(timber, side * x, 1.65, 4.41, 0.21, 3.3, 0.21);
      s.box(0xffb93d, side * 2.74, 3.52, 3.98, 3.18, 0.26, 1.75, 0, 0.22);
      s.box(CREAM, side * 2.74, 1.18, 4.41, 2.71, 0.16, 0.2);
      for (const tilt of [-1, 1]) s.box(CREAM, side * 2.73, 0.73, 4.41, 2.62, 0.14, 0.16, 0, 0, 0.34 * tilt);
    }
  }
  if (mission) {
    s.box(wall, 2.45, 6.7, -1.38, 2, 4.4, 2.1);
    s.disc(timber, 2.45, 7.71, -0.28, 0.66, 0.16);
    s.at(2.45, 9.65, -1.38, Math.PI / 4).drum(roof, 0, 0, 0, 2.06, 1.7, 4, 0.18);
  }
}

function villa(s: Scenery, palace: boolean): void {
  const trim = palace ? GOLD : WHITE;
  const floors = palace ? 3 : 2;
  for (let i = 0; i < floors; i++) {
    const f = s.at(0, i * 3.85, 0);
    const w = 10 - i * 1.6;
    f.box(palace ? 0xf5a62a : 0xdbe8ee, 0, 1.95, 0, w, 3.9, 6.3);
    f.box(trim, 0, 3.82, 0, w + 0.8, 0.46, 7.08);
    for (const side of [-1, 1]) {
      const facade = f.at(0, 0, 0, side === 1 ? 0 : Math.PI);
      for (const j of [-1, 0, 1]) windowPane(facade, j * w * 0.318, 1.96, 3.18, w * 0.28, 2.78, j === 0 && i === 0);
      facade.box(trim, w * 0.49, 1.9, 3.2, 0.48, 3.8, 0.62);
      windowPane(f.at(0, 0, 0, side * Math.PI / 2), 0, 1.96, w / 2, 4.6, 2.6);
    }
  }
  door(s, 3.36);
  if (palace) {
    for (const side of [-1, 1]) {
      s.box(GOLD, side * 2.17, 5.92, 3.58, 0.52, 11.64, 0.67);
      s.box(0x21cfff, side * 1.67, 7.27, 3.58, 0.48, 7.5, 0.24);
      s.box(GOLD, side * 1.02, 3.69, 3.94, 2.56, 0.39, 1.96, 0, 0, -side * 0.55);
    }
    s.box(CREAM, 0, 11.78, 0, 5.2, 0.34, 5.2);
    crown(s.at(0, 12, 0, 0, 1.8));
  } else {
    s.box(AQUA, -1.05, 7.95, 0, 4.79, 0.2, 4.3);
    for (const side of [-1, 1]) s.box(WHITE, 2.5 * side - 1.05, 8, 0, 0.22, 0.48, 4.78);
    s.drum(timber, 3.23, 9.11, -1.38, 0.09, 2.36, 6);
    s.drum(CREAM, 3.23, 10.35, -1.38, 1.42, 0.64, 10, 0.06);
    for (const x of [2.35, 3.47]) {
      s.box(GOLD, x, 8.16, 1.18, 0.86, 0.27, 2);
      s.box(WHITE, x, 8.56, 0.41, 0.86, 0.18, 1.14, 0, 0.78);
    }
  }
}

function crown(s: Scenery): void {
  s.drum(GOLD, 0, 0.31, 0, 0.82, 0.6, 10, 1.15);
  for (let i = 0; i < 5; i++) s.at(0, 0, 0, i * Math.PI * 0.4).drum(GOLD, 0, 0.86, 0.72, 0.52, 1, 5, 0);
  s.disc(0xfb4f74, 0, 0.47, 0.96, 0.25, 0.17);
}

export function residences(level: LoadedLevel, group: THREE.Group) {
  const starter = new Scenery();
  level.rivalBases.clear();
  for (const [i, home] of HOMES.entries()) {
    const { id, x, z, style, tint } = home;
    if (id === 'player') {
      cottage(starter.at(x, 0, z, Math.PI), tint, style);
      door(starter.at(x, 0, z), 3.12);
      for (const side of [-1, 1]) {
        starter.box(WHITE, side * 2.22, 0.96, 56.83, 0.59, 1.92, 0.59);
        starter.box(GOLD, side * 2.22, 1.98, 56.83, 0.78, 0.26, 0.78);
      }
      continue;
    }
    const yard = new Scenery();
    const garden = yard.at(x, 0, z);
    garden.box(0x81cc37, 0, 0.025, 0.85, 14.4, 0.05, 14.6);
    garden.box(0x55ac39, 0, 0.052, 0, 10.83, 0.008, 7.58);
    garden.box(CREAM, 0, 0.056, 5.55, 3.1, 0.026, 5.32);
    for (const side of [-1, 1]) {
      garden.box(WHITE, side * 7.1, 0.38, 0.84, 0.32, 0.76, 14.56);
      garden.box(0x32a646, side * 6.54, 0.52, 0.6, 0.88, 1.04, 13.9);
      for (let j = 0; j < 7; j++) {
        garden.rock(j % 2 ? 0x59b633 : 0x77c526, side * 6.48, 0.96, j * 2 - 5.12, 0.68, 0.65, 1.17);
      }
      for (let j = 0; j < 4; j++) {
        const dx = side * (2.72 + j * 1.17);
        garden.rock(0x62ad26, dx, 0.71, 7.46, 0.81, 0.67, 0.46);
        garden.rock(j % 2 ? 0xff7a9c : 0xffec62, dx, 1.25, 7.52, 0.26, 0.22, 0.22);
      }
      garden.box(CREAM, side * 4.5, 0.38, 8, 5.43, 0.76, 0.38);
      garden.box(tint, side * 4.5, 0.8, 8, 5.5, 0.13, 0.4);
      garden.box(WHITE, side * 1.85, 0.82, 8, 0.68, 1.64, 0.68);
      garden.box(GOLD, side * 1.85, 1.68, 8, 0.82, 0.24, 0.82);
      garden.box(WHITE, side * 1.85, 1.99, 8, 0.5, 0.41, 0.5);
      level.staticColliders.push(solid(x + side * 6.8, z + 0.85, 0.94, 14.5, 0.98), solid(x + side * 4.28, z + 8, 5.52, 0.4, 0.86));
    }
    if (style === 'villa' || style === 'palace') villa(garden, style === 'palace');
    else cottage(garden, tint, style);
    const large = style === 'villa' || style === 'palace';
    level.staticColliders.push(solid(x, z, large ? 10.3 : 8.9, 6.65, style === 'palace' ? 14 : large ? 8 : 6.8));
    if (large) {
      garden.box(WHITE, -3.93, 0.11, 5.62, 4.46, 0.18, 3.28);
      garden.box(0x0bdce7, -3.93, 0.21, 5.62, 4.06, 0.06, 2.88);
    } else {
      for (let j = 0; j < 3; j++) {
        garden.rock(0x72c532, -4.8 + j, 0.57, 5.63, 0.88, 0.75, 0.78);
        garden.rock(tint, -4.8 + j, 1.19, 5.63, 0.29, 0.3, 0.28);
      }
    }
    const podium = garden.at(3.7, 0, 5.55);
    podium.box(0xc8a589, 0, 0.31, 0, 1.94, 0.62, 1.94);
    podium.box(WHITE, 0, 0.71, 0, 2.14, 0.21, 2.14);
    podium.drum(tint, 0, 0.87, 0, 0.94, 0.15);
    if (i % 3 === 0) crown(podium.at(0, 1, 0));
    else if (i % 3 === 1) podium.gem(0, 2.1, 0, 1.01, GOLD, 0xffec76);
    else {
      for (let j = 0; j < 5; j++) {
        const a = j * Math.PI * 0.4;
        podium.drum(GOLD, Math.sin(a) * 0.44, 2.02 + Math.cos(a) * 0.44, 0, 0.51, 1.42, 5, 0, 0, -a);
      }
    }
    level.rivalBases.set(id, { id, isVip: style === 'palace', position: new THREE.Vector3(x + 3.7, 0.13, z + 5.55) });
    group.add(yard.mesh(id));
  }
  const cottageMesh = starter.mesh('player_starter_cottage');
  const cottageBox = solid(0, 52.5, 9, 6.6, 6.8);
  level.staticColliders.push(cottageBox);
  group.add(cottageMesh);
  return (visible: boolean) => {
    cottageMesh.visible = visible;
    cottageBox.enabled = visible;
  };
}
