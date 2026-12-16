import { AQUA, GOLD, Scenery, solid, TAU, WHITE } from './Scenery';
import { treasury } from './GoldBank';
import { entryArch } from './HeistRoutes';
import type { LoadedLevel } from '../LevelLoader';

const purple = 0x7036c7, violet = 0xc06aff, night = 0x432872;

function spire(s: Scenery, height: number) {
  s.drum(night, 0, height / 2, 0, 2.42, height, 8);
  for (let i = 0; i < 8; i++) {
    const f = s.at(0, 0, 0, i * TAU / 8);
    f.box(GOLD, 0, height / 2, 2.33, 0.23, height, 0.3);
    f.box(violet, 0, height - 2.51, 2.51, 0.68, 2.28, 0.23);
  }
  s.drum(GOLD, 0, height, 0, 2.92, 0.63, 8);
  s.drum(purple, 0, height + 3, 0, 2.81, 6, 8, 0.06);
  s.gem(0, height + 6.3, 0, 0.79, GOLD, 0xffe08d);
}

function crystal(s: Scenery, x: number, z: number, h: number): void {
  for (let j = -1; j <= 1; j++) {
    const y = j ? h * 0.55 : h;
    s.drum(j ? 0xa726fc : 0x9552ff, x + j, y * 0.36, z, y * 0.2, y * 0.72, 5, 0.9, 0, -j * 0.41);
    s.drum(0xe990ff, x + j * (1 + y * 0.18), y * 0.85, z, y * 0.18, y * 0.36, 5, 0, 0, -j * 0.41);
  }
}

export function deepVault(s: Scenery, level: LoadedLevel) {
  entryArch(s.at(0, 0, -30.5), GOLD, purple, 6.65);
  treasury(s.at(10, 0, -73, 0, 1.17), GOLD, purple, night);
  s.gem(10, 6, -70.6, 2.74, 0x9964ff, 0xffacff);
  for (const x of [-1, 21]) spire(s.at(x, 0, -73), 13);
  spire(s.at(10, 0, -76), 18);
  // Front-facing cascades frame the keep above the two outer loot lanes.
  for (const x of [-5.7, 25.1]) {
    const water = s.at(x, 0, -72);
    for (let j = -3; j <= 3; j++) {
      const h = 8.74 - 0.28 * j * j;
      water.box(j % 2 ? 0x259fed : AQUA, 0.73 * j, h / 2, 0, 0.74, h, 1.77);
      water.box(0xc8ffff, 0.73 * j, h, 0, 0.74, 0.19, 1.87);
      water.rock(WHITE, 0.73 * j, 0.54, 1.19, 0.89, 0.87, 0.93);
    }
    water.drum(AQUA, 0, 0.08, 0.43, 3.2, 0.19, 12);
    level.staticColliders.push(solid(x, -72, 5.4, 2.55, 8.5));
  }
  // Beacon terrace on the west. The beam is visible above the approach roofs.
  const tower = s.at(-21, 0, -73);
  tower.drum(night, 0, 6, 0, 5, 12, 10);
  tower.drum(GOLD, 0, 12, 0, 5.5, 0.75, 10);
  tower.gem(0, 16.82, 0, 4.24, purple, violet);
  tower.drum(0xfca0ff, 0, 29, 0, 0.52, 22, 8);
  tower.drum(WHITE, 0, 29, 0, 0.24, 23, 8);
  tower.disc(GOLD, 0, 5, 4.56, 3.95, 0.76, 10);
  tower.disc(night, 0, 5, 5.01, 3.48, 0.36, 10);
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5;
    tower.drum(GOLD, Math.sin(a), 5 + Math.cos(a), 5.3, 1.28, 3.37, 5, 0, 0, -a);
  }
  for (const side of [-1, 1]) {
    const x = side * 28.4;
    const falls = s.at(x, 0, -55, -side * Math.PI / 2);
    for (let i = -6; i <= 6; i++) {
      // Keep the eastern course entrance and its raised return landing clear.
      if (side === 1 && i >= 2) continue;
      const height = 5.5 + Math.cos(i * 1.38) * 2.5;
      falls.rock(0x504165, i * 2.74, 1.32, -0.9, 3.85, height, 3.76, i);
    }
    for (let i = -4; i <= 4; i++) {
      const h = 6.64 + Math.cos(i * 0.49);
      falls.box(i % 2 ? AQUA : 0x33c4fb, i * 0.73, h / 2, 2.89, 0.74, h, 0.71);
      falls.box(0xaefbff, i * 0.73, h - 0.1, 2.9, 0.74, 0.2, 0.75);
      falls.rock(WHITE, i * 0.73, 0.45, 3.15, 0.77, 0.6, 0.72);
    }
    crystal(s, side * 26.4, -63, 10.4);
    level.staticColliders.push(solid(side * 28, -55, 6.6, 8, 8), solid(side * 28, -65, 6, 12, 8));
    if (side === -1) {
      crystal(s, -26.4, -39, 10.4);
      level.staticColliders.push(solid(-28, -39, 6, 8, 8));
    }
  }
  level.staticColliders.push(solid(-21, -71.7, 9.45, 8.15, 14), solid(10, -72.6, 24, 4.85, 12));
  // Approximate the swung-open treasury door, leaving the central aisle clear.
  for (let i = 0; i < 3; i++) level.staticColliders.push(solid(15.3 + i * 1.13, -70.1 + i * 2.83, 2.46, 3.04, 8));
  // Compass inlay at the Warden's dais.
  s.drum(GOLD, 0, 0.55, -54, 4.7, 0.04, 32);
  s.drum(purple, 0, 0.58, -54, 4.38, 0.035, 32);
  for (let j = 0; j < 4; j++) s.box(GOLD, 0, 0.6 + j * 0.006, -54, 0.82, 0.015, j % 2 ? 6.12 : 8.31, j * TAU / 8);
}
