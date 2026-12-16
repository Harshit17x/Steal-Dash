import type { LoadedLevel } from '../LevelLoader';
import { CREAM, GOLD, palm, Scenery, solid, TAU, WHITE } from './Scenery';
import { entryArch } from './HeistRoutes';

const green = 0x059252;
const bronze = 0xaf5d18;

// Vault portal faces local +Z. Recess the loot in a dark round mouth and
// hinge the wheel door out to one side of the sightline.
export function treasury(s: Scenery, trim: number, wall: number, carpet: number): void {
  s.box(wall, 0, 5.1, -1, 19, 10.2, 2.2);
  s.box(trim, 0, 10.26, -0.8, 20, 0.68, 2.9);
  s.box(CREAM, 0, 10.84, -0.8, 19, 0.55, 2.53);
  s.disc(bronze, 0, 4.38, 0.23, 5, 0.55, 32);
  s.disc(GOLD, 0, 4.38, 0.57, 4.78, 0.49, 32);
  s.disc(0x44213a, 0, 4.38, 0.86, 4.08, 0.39, 32);
  for (let i = 0; i < 16; i++) {
    const a = i * TAU / 16;
    s.disc(WHITE, Math.sin(a) * 4.46, 4.38 + Math.cos(a) * 4.46, 0.85, 0.14, 0.14, 8);
  }
  for (const sign of [-1, 1]) {
    s.box(carpet, sign * 7, 6.44, 0.23, 2, 6.6, 0.32);
    s.box(trim, sign * 7, 4.41, 0.44, 1.34, 1.34, 0.22, 0, 0, Math.PI / 4);
    s.drum(wall, sign * 9.05, 4.9, 0.1, 0.84, 9.8, 10);
    for (const y of [0.7, 9.58]) s.drum(trim, sign * 9.05, y, 0.1, 1.16, 0.8, 10);
    for (let j = 0; j < 4; j++) {
      for (let k = 0; k < 4 - j; k++) s.box(GOLD, sign * (3.5 - k * 0.82 - j * 0.4), 1.42 + j * 0.57, 1.3, 0.77, 0.54, 0.48);
    }
  }
  const door = s.at(4.51, 0, 1.08, -1.19);
  door.disc(bronze, 4, 4.37, 0, 4.07, 0.9);
  door.disc(GOLD, 4, 4.37, 0.46, 3.8, 0.52);
  door.disc(0xe37f0b, 4, 4.37, 0.76, 3.25, 0.19);
  for (let i = 0; i < 4; i++) door.box(GOLD, 4, 4.37, 0.93, 0.32, 6.65, 0.36, 0, 0, i * Math.PI / 4);
  door.disc(GOLD, 4, 4.37, 1.19, 1.11, 0.52);
  door.disc(WHITE, 4, 4.37, 1.5, 0.61, 0.09);
}

function clockTower(s: Scenery) {
  s.box(CREAM, 0, 8, 0, 5.4, 16, 5.4);
  for (const y of [1, 9.64, 15.8]) s.box(GOLD, 0, y, 0, 6.38, 0.63, 6.38);
  for (let side = 0; side < 4; side++) {
    const f = s.at(0, 0, 0, side * Math.PI / 2);
    f.box(green, 0, 5.6, 2.76, 1.88, 7.73, 0.25);
    f.disc(GOLD, 0, 12.76, 2.8, 2.52, 0.4);
    f.disc(WHITE, 0, 12.76, 3.06, 2.12, 0.23);
    for (let j = 0; j < 12; j++) {
      const a = j * TAU / 12;
      f.box(0x5a3527, Math.sin(a) * 1.76, 12.76 + Math.cos(a) * 1.76, 3.23, 0.15, 0.41, 0.14, 0, 0, -a);
    }
    f.box(0x291c38, 0.44, 13.23, 3.32, 0.19, 1.53, 0.18, 0, 0, -0.78);
    f.box(0x291c38, -0.42, 13, 3.32, 0.19, 1.23, 0.18, 0, 0, 1.05);
  }
  s.at(0, 18, 0, Math.PI / 4).drum(GOLD, 0, 0, 0, 4.41, 4, 4, 0.12);
  s.gem(0, 20.52, 0, 0.81, GOLD, 0xffee91);
}

export function goldBank(s: Scenery, level: LoadedLevel) {
  const blocks = level.staticColliders;
  blocks.push(solid(-105.4, 3.1, 5.4, 5.4, 19), solid(-108, 20, 2.4, 19, 10),
    solid(-60.7, 33.9, 4.34, 4.55, 6.9), solid(-89, 4, 1, 1, 5.5), solid(-89, 36, 1, 1, 5.5));
  for (let i = 0; i < 3; i++) blocks.push(solid(-106.4 + i * 2.47, 15.38 - i * 0.98, 2.68, 2.2, 7));
  entryArch(s.at(-60.5, 0, 20, Math.PI / 2), GOLD, green, 6.05);
  clockTower(s.at(-105.4, 0, 3.1));
  const bank = s.at(-108.9, 0, 20, Math.PI / 2);
  treasury(bank, GOLD, CREAM, green);
  bank.gem(0, 4.8, 1.7, 1.48, GOLD, 0xffec74);
  s.box(GOLD, -88, 0.013, 20, 40, 0.026, 5.62);
  s.box(green, -88, 0.034, 20, 40, 0.022, 5.17);
  for (const z of [12, 28]) {
    for (const x of [-72, -96]) {
      s.drum(CREAM, x, 4.85, z, 1.03, 3.75, 12, 0.91);
      s.drum(GOLD, x, 6.86, z, 1.36, 0.53);
      s.gem(x, 8.24, z, 0.9, green, 0x81ffaa);
    }
  }
  // A sunken furnace and copper supply pipes flank the Foundry entrance.
  const forge = s.at(-60.7, 0, 33.9, -Math.PI / 2);
  forge.drum(0x5d3b38, 0, 2.4, 0, 2.25, 4.8, 12, 0.85);
  forge.disc(0x301e34, 0, 1.96, 1.93, 1.7, 0.64);
  forge.disc(0xff630b, 0, 1.96, 2.29, 1.32, 0.19);
  forge.disc(0xffdc2c, 0, 1.6, 2.42, 0.94, 0.14);
  for (const y of [0.45, 4.46]) forge.drum(0xe58641, 0, y, 0, 2.31, 0.45);
  for (let i = 0; i < 3; i++) forge.drum(bronze, (i - 1) * 0.97, 5.3 + i, 0, 0.44, 2.45 + i);
  for (const z of [4, 36]) palm(s, -89, z);
  // The entrance pedestal marks the real first relic, no decorative duplicate.
  s.drum(GOLD, -66, 0.08, 20, 1.99, 0.16, 16);
  s.drum(0x8cff43, -66, 0.18, 20, 1.66, 0.08, 16);
}
