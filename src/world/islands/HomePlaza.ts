import { Group } from 'three';
import { animateCompanion, companion } from '../../entities/Companion';
import type { LoadedLevel } from '../LevelLoader';
import { AQUA, CREAM, GOLD, palm, paving, railing, Scenery, shore, solid, TAU, WHITE } from './Scenery';
import { residences } from './Residences';

function fountain(s: Scenery) {
  for (const [radius, y, h, tint] of [
    [13.1, 0.002, 0.004, 0xe8a17b], [12.79, 0.005, 0.004, 0xffdfb4],
    [11.3, 0.008, 0.005, 0xea9466], [10.25, 0.016, 0.012, 0xffdab5],
    [7.6, 0.025, 0.012, 0xedaa80], [7, 0.034, 0.012, 0xffdfbb],
    [4.8, 0.06, 0.06, 0xde936c], [4.36, 0.24, 0.41, 0x958e91],
    [4.42, 0.52, 0.21, WHITE], [4, 0.63, 0.13, 0x10d5f3], [2.29, 1.24, 1.2, 0x58b2de],
    [2.45, 1.86, 0.22, GOLD], [2.55, 2.1, 0.29, WHITE], [2.37, 2.29, 0.16, AQUA],
    [1.04, 2.6, 0.62, 0x229cc6], [1.19, 2.96, 0.16, WHITE],
  ] as const) s.drum(tint, 0, y, 0, radius, h, 48);
  for (let i = 0; i < 8; i++) {
    const jet = s.at(0, 0, 0, i * TAU / 8);
    jet.box(GOLD, 0, 0.42, 4.22, 0.7, 0.64, 0.54);
    for (let j = 0; j < 6; j++) {
      const t = j / 6;
      jet.box(j === 0 ? WHITE : 0x89fcff, 0, 2.36 - t * t * 1.69, 2.29 + 0.92 * t, 0.52, 0.11, 0.25 + 0.57 * t, 0, Math.atan(t * 3.68));
    }
    jet.rock(WHITE, 0, 0.76, 3.17, 0.58, 0.25, 0.52);
  }
}

function flowerBed(s: Scenery, length: number): void {
  s.box(WHITE, 0, 0.26, 0, length, 0.52, 1.46);
  s.box(0x38ad50, 0, 0.55, 0, length - 0.2, 0.43, 1.31);
  for (let i = 0; i < length - 1; i++) {
    const x = i + 0.84 - length / 2;
    s.rock(i % 2 ? 0x66bc32 : 0x90cb1a, x, 0.81, 0, 0.89, 0.57, 0.71);
    s.rock(i % 3 ? 0xff548f : 0xffec62, x, 1.22, i % 2 ? 0.32 : -0.22, 0.33, 0.31, 0.33);
  }
}

// Keep the tall parts behind the gardens so the promenade stays wide open.
function rockyCoast(s: Scenery, level: LoadedLevel) {
  for (const [a, b] of [[-34, -5], [16, 52]] as const) {
    for (let x = a; x <= b; x += 2.6) {
      const h = 2.9 + 1.1 * Math.cos(x * 1.7);
      s.rock(x % 3 < 1 ? 0x705b66 : 0x907078, x, h - 0.91, -11.92, 2.31, h, 1.85, x);
      s.rock(0x6fad22, x, 1.47, -10.68, 1.6, 0.95, 0.91, x);
    }
    level.staticColliders.push(solid((a + b) / 2, -11.22, b - a + 1, 2.42, 5.2));
  }
  for (const x of [-32.3, -20, -6.6, 18.7, 30, 40.8, 51.9]) palm(s, x, -10.64, 1.44);
  for (const x of [-19.1, 24.3, 47.7]) {
    const falls = s.at(x, 0, -9.42);
    for (const side of [-1, 1]) {
      falls.rock(0x755568, 2.12 * side, 1.2, -1.34, 1.52, 4.3, 1.75, side);
      falls.rock(0x68b836, 1.85 * side, 2, -0.27, 0.91, 0.9, 0.79);
    }
    for (let j = -2; j <= 2; j++) {
      const h = 4.8 - 0.3 * Math.abs(j);
      falls.box(j % 2 ? 0x16c6fa : AQUA, j * 0.47, h / 2, 0, 0.48, h, 0.92);
      falls.box(0xc6fcff, j * 0.47, h, 0, 0.48, 0.13, 0.94);
      falls.rock(WHITE, j * 0.5, 0.55, 0.37, 0.59, 0.58, 0.63);
    }
    level.staticColliders.push(solid(x, -9.7, 5.8, 2.05, 5));
  }
  for (const z of [-7, -2, 4, 8, 14, 19, 25, 32, 37, 43]) {
    s.rock(0x776073, 54.77, 0.42, z, 2.36, 2.77, 3.85, z);
    s.rock(0x58b728, 53.79, 1.61, z, 1.62, 1.13, 2, z);
  }
  level.staticColliders.push(solid(53.83, 18, 2.59, 54, 2.76));
}

function shop(s: Scenery, tint: number) {
  s.box(0x9f5030, 0, 1.62, 0, 5.6, 3.24, 2.6);
  s.box(0x5d352b, 0, 2, 1.31, 5, 1.95, 0.1);
  s.box(0xf7953c, 0, 1.08, 1.48, 5.72, 0.25, 0.93);
  for (let i = -4; i <= 4; i++) {
    const stripe = i % 2 === 0 ? tint : WHITE;
    s.box(stripe, i * 0.7, 3.87, 0.6, 0.7, 0.32, 3.96, 0, 0.33);
    s.box(stripe, i * 0.7, 3.01, 2.4, 0.7, 0.6, 0.33);
    s.box(tint, i * 0.55, 0.6, 1.33, 0.48, 0.87, 0.1);
    s.disc(stripe, i * 0.7, 2.76, 2.4, 0.35, 0.32);
    if (Math.abs(i) === 3) {
      s.drum(GOLD, i * 0.57, 1.36, 1.62, 0.28, 0.31);
      s.rock(0xffef9f, i * 0.57, 1.81, 1.62, 0.32, 0.41, 0.32);
      s.drum(GOLD, i * 0.57, 2.15, 1.62, 0.28, 0.12);
    }
  }
  // Put the coloured landing pads at the actual interaction points.
  s.drum(WHITE, 0, 0.021, 3.4, 1.5, 0.035, 24);
  s.drum(tint, 0, 0.045, 3.4, 1.34, 0.022, 24);
  for (const side of [-1, 1]) {
    s.box(WHITE, side * 0.32, 0.063, 3.4, 0.94, 0.018, 0.25, -side * Math.PI / 5);
  }
}

// Match the shell, wings and crest on the hatch cards. The decorated belt
// reads from either side of the market aisle.
function displayEgg(s: Scenery, tier: 'common' | 'rare' | 'mythic') {
  const rare = tier === 'rare', mythic = tier === 'mythic';
  const shell = rare ? 0x2d7cff : mythic ? 0x8930d6 : CREAM;
  const jewel = rare ? AQUA : mythic ? 0xfc65ec : 0xff7352;
  s.egg(shell);
  s.drum(0xb56523, 0, -0.19, 0, 0.945, 0.25, 24);
  s.drum(GOLD, 0, -0.18, 0, 0.966, 0.18, 24);
  for (let i = 0; i < 8; i++) {
    const spot = s.at(0, 0, 0, i * TAU / 8);
    if (i % 2 === 0) {
      spot.box(GOLD, 0, -0.17, 0.98, 0.39, 0.39, 0.1, 0, 0, Math.PI / 4);
      spot.box(jewel, 0, -0.17, 1.04, 0.28, 0.28, 0.08, 0, 0, Math.PI / 4);
      spot.oval(WHITE, -0.046, -0.11, 1.09, 0.04, 0.04, 0.02);
    }
    const y = i % 2 ? 0.58 : 0.33;
    const z = 0.89 * Math.sqrt(1 - (y / 1.18) ** 2) * (1 - y / 1.18 * 0.22);
    spot.oval(jewel, 0, y, z - 0.026, 0.123, 0.129, 0.081);
    spot.oval(jewel, 0, -0.65, 0.797, 0.115, 0.122, 0.078);
    if (mythic) spot.drum(GOLD, 0, 1.18, 0.32, 0.13, i % 2 ? 0.29 : 0.48, 5, 0);
  }
  if (mythic) s.drum(GOLD, 0, 1, 0, 0.44, 0.18);
  if (rare || mythic) for (const sign of [-1,1]) {
    for (let i = 0; i < 3; i++) {
      s.oval(i === 1 ? WHITE : jewel, sign * (0.87 + i * 0.12), 0.05 + i * 0.14, 0,
        0.14, 0.33 + 0.06 * i, 0.15, 0, -sign * 0.55);
    }
  }
}

function market(level: LoadedLevel, s: Scenery, group: Group) {
  const booths = [24, 31, 38];
  booths.forEach((x, i) => {
    shop(s.at(x, 0, 15), [0xfa3c5a, 0x248cff, 0xa542ff][i]!);
    level.staticColliders.push(solid(x, 15, 5.72, 3.25, 4.48));
  });
  displayEgg(s.at(24, 5.77, 15, 0, 1.4), 'common');
  displayEgg(s.at(22.75, 1.79, 16.59, 0, 0.51), 'common');
  displayEgg(s.at(25.25, 1.79, 16.59, 0, 0.51), 'common');
  s.box(WHITE, 31, 4.55, 15, 3.3, 0.42, 1.35);
  s.box(0x2587ef, 31.04, 5, 15, 3.07, 0.67, 1.27);
  s.box(0x1b5de0, 31.76, 5.64, 15, 1.58, 1.2, 1.28);
  for (let i = 0; i < 3; i++) s.box(GOLD, 30.41 + i * 0.38, 5.24 + i * 0.22, 15, 0.2, 0.26, 1.42);
  const pup = companion('blocky_pup');
  pup.position.set(24, 1.61, 16.74);
  const aura = new Scenery();
  aura.gem(0, 0, 0, 0.89, 0x9b24ef, 0xfc98ff);
  for (let i = 0; i < 20; i++) {
    const orbit = aura.at(0, 0, 0, i * TAU / 20);
    orbit.box(i % 2 ? AQUA : WHITE, 0, 0, 1.48, 0.44, 0.13, 0.14);
    if (i % 5 === 0) orbit.gem(0, 0.22, 1.48, 0.24, GOLD, WHITE);
  }
  const halo = aura.mesh('aura_shop_sign');
  halo.position.set(38, 5.87, 15);
  halo.rotation.z = 0.49;
  group.add(pup, halo);
  // Display stock at customer eye level, below the awning.
  for (const side of [-1, 1]) {
    s.box(WHITE, 31 + side * 0.47, 1.31, 16.6, 0.64, 0.2, 0.74);
    s.box(0x247cff, 31 + side * 0.47, 1.54, 16.58, 0.58, 0.3, 0.71);
    s.gem(38 + side * 0.48, 1.75, 16.65, 0.42, side > 0 ? 0xa542ff : 0x00dbfe, WHITE);
  }

  const cave = s.at(48, 0, 12, -Math.PI / 6, 0.96);
  cave.box(0x231535, 0, 2.66, 0, 6, 5.32, 1.6);
  for (let i = -4; i <= 4; i++) {
    const a = i * Math.PI / 8;
    cave.rock(i % 2 ? 0x483458 : 0x655079, 4.7 * Math.sin(a), 0.65 + 5 * Math.cos(a), 0, 2.45, 2.41, 2.75, a);
    cave.box(0xbd56fe, 3.09 * Math.sin(a), 0.62 + 3.5 * Math.cos(a), 2.14, 0.32, 1.6, 0.25, 0, 0, Math.PI / 2 - a);
  }
  for (const dir of [-1, 1]) {
    cave.rock(0xfb33ee, dir * 1.21, 6.86, 2.72, 1.71, 1.04, 0.7, 0, dir * 0.46);
    cave.rock(0x36114e, dir * 1.21, 7.17, 3.09, 1.01, 0.49, 0.51, 0, dir * 0.46);
    cave.gem(3.3 * dir, 1.46, 2.8, 1.13, 0x9144ea, 0xe3a8ff);
  }
  for (let i = -1; i <= 1; i++) level.staticColliders.push(solid(48 + i * 3.41, 12 + i * 1.94, 4.27, 4.55, 7));
  // Hotspots are on the customer side. Keep each usable without crossing a counter.
  const spots: Record<string, [number, number]> = {
    egg_common: [24, 18.4], egg_rare: [22, 24], egg_mythic: [27, 24],
    stall_shoe_shop: [31, 18.4], stall_aura_shop: [38, 18.4],
    black_market_kiosk: [45.5, 16.5], rebirth_portal: [46, 31],
    ad_booth_2x: [33, 25], ad_booth_vip: [39, 25],
  };
  for (const node of level.hubInteractables) {
    const spot = spots[node.id];
    if (!spot) continue;
    const [x, z] = spot;
    node.position.set(x, 0.8, z);
    if (node.kind === 'egg' && node.tier !== 'common') {
      s.drum(GOLD, x, 0.18, z, 1.27, 0.36);
      s.drum(0x202950, x, 0.37, z, 1.1, 0.14, 20);
      displayEgg(s.at(x, 1.58, z), node.tier === 'rare' ? 'rare' : 'mythic');
    }
    if (node.kind === 'ad_2x' || node.kind === 'ad_vip') {
      s.drum(0x482574, x, 0.25, z, 1.38, 0.5);
      s.gem(x, 1.91, z, 1, node.kind === 'ad_2x' ? 0x24c568 : 0x9631fe, GOLD);
    }
  }
  const portal = s.at(48, 0, 31, -Math.PI / 2);
  portal.disc(GOLD, 0, 2.52, 0, 3.16, 0.81);
  portal.disc(0x6930cc, 0, 2.52, 0.45, 2.83, 0.36);
  portal.disc(0xf787ff, 0, 2.52, 0.7, 2.09, 0.2);
  portal.disc(0x5c40da, 0, 2.52, 0.85, 1.8, 0.17);
  level.staticColliders.push(solid(48, 31, 1.45, 6.3, 5.7));
  return (t: number) => {
    pup.rotation.y = Math.PI + 0.39 * Math.sin(t * 1.54);
    pup.rotation.z = 0.06 * Math.sin(t * 2.7);
    animateCompanion(pup, t, true);
    halo.rotation.y = t * 0.85;
    halo.position.y = 5.87 + 0.18 * Math.sin(2.3 * t);
  };
}

function gate(level: LoadedLevel, group: Group, x: number, z: number, tint: number) {
  const s = new Scenery();
  s.box(0x392459, x, 1.82, z, 8, 3.64, 0.55);
  s.box(tint, x, 1.82, z + 0.28, 7.8, 3.39, 0.17);
  s.disc(0x382457, x, 2.02, z + 0.42, 2.25, 0.29);
  s.disc(GOLD, x, 2.54, z + 0.63, 0.87, 0.2);
  s.disc(0x382457, x, 2.54, z + 0.76, 0.51, 0.12);
  s.box(GOLD, x, 1.72, z + 0.75, 2.1, 1.53, 0.39);
  s.disc(0x382457, x, 1.82, z + 0.98, 0.24, 0.1);
  const mesh = s.mesh('shortcut_gate_' + x);
  const box = solid(x, z, 8, 0.83, 4);
  group.add(mesh);
  level.staticColliders.push(box);
  return { mesh, collider: box };
}

export function homePlaza(level: LoadedLevel) {
  const group = new Group();
  group.name = 'plaza_district';
  level.arenaGroup.add(group);
  const s = new Scenery();
  const floor = new Scenery();
  // Widen the eastern shopping district, plus a 7 m seafront promenade.
  for (const bounds of [level.zoneBounds.hub, level.safeZone]) {
    bounds.maxX = 55;
    bounds.maxZ = 65;
  }
  level.playerSpawn.set(-38, 0.15, 20);
  level.playerSpawnYaw = Math.PI / 2;
  paving(floor, 5, 26.5, 100, 77, 0xdb9e7b, 0xffd4b4);
  const blocks = level.staticColliders;
  blocks.push(solid(5, 26.5, 100, 77, 0, -1), solid(-40, -14, 8, 4.1, 0, -1));
  floor.box(0x53cce5, -40, -0.49, -14, 8, 1, 4);
  // Perimeter gaps line up with all three bridges, including the new Laser Hall shortcut.
  const walls = [
    [5, 64.6, 99, 0.66], [54.6, 26.5, 0.66, 76], [-44.6, 2, 0.66, 28],
    [-44.6, 44.25, 0.66, 40.5], [-20, -11.6, 32, 0.66], [29.25, -11.6, 50.5, 0.66],
  ] as const;
  for (const [x, z, w, d] of walls) {
    const span = Math.max(w, d);
    const edge = s.at(x, 0, z, d > w ? Math.PI / 2 : 0);
    railing(edge, span);
    shore(edge, span);
    blocks.push(solid(x, z, w, d, 1.24));
  }
  rockyCoast(s, level);
  const plaza = floor.at(0, 0, 12);
  fountain(plaza);
  blocks.push(solid(0, 12, 6.94, 6.94, 2.4));
  const jewel = new Scenery();
  jewel.gem(0, 0, 0, 2.29, 0x0174fb, 0x17dfff);
  jewel.drum(0xacfaff, 0, 0, 0, 2.31, 0.07, 8);
  for (let i = 0; i < 8; i++) {
    const facet = jewel.at(0, 0, 0, i * TAU / 8);
    facet.box(0x96f7ff, 0, 0.46, 1.86, 0.05, 1.26, 0.055, 0, -0.76);
    facet.box(i % 2 ? 0x57e6ff : 0x128aff, 0, -1.025, 1.16, 0.06, 3.08, 0.07, 0, 0.835);
  }
  const diamond = jewel.mesh('plaza_diamond');
  diamond.position.set(0, 5.5, 12);
  for (const [x, z] of [[-13, 8], [12, 8], [-13, 17], [13, 17], [-32, 11], [-23, 10],
    [-38, 33], [-22, 38], [-39, 53], [16, 35], [29, 36], [51, 42], [50, 5], [15.4, 28.6]] as const) {
    palm(s, x, z, 1.12);
    blocks.push(solid(x, z, 1.18, 1.18, 5.9));
  }
  for (const x of [-18, 17]) {
    const bench = s.at(x, 0, 12.45, -Math.sign(x) * Math.PI / 2);
    for (const side of [-1, 1]) bench.box(0x58444b, side * 1.45, 0.34, 0, 0.33, 0.68, 1.08);
    bench.box(0xc87839, 0, 0.72, 0, 4, 0.22, 1.15);
    bench.box(0xeea351, 0, 1.21, -0.5, 4, 0.67, 0.18);
    blocks.push(solid(x, 12.45, 1.14, 4, 1.36));
  }
  floor.drum(0x74d33b, -38, 0.015, 20, 1.86, 0.03, 28);
  floor.drum(0xc6ff67, -38, 0.042, 20, 1.61, 0.034, 28);
  floor.box(0x56bd54, 0, 0.01, 40.5, 30.5, 0.02, 34);
  floor.box(0xfbe7c7, 0, 0.023, 34, 21.5, 0.012, 20);
  floor.box(0xffdaa4, 0, 0.035, 50.9, 3.9, 0.023, 13.9);
  for (const side of [-1, 1]) {
    palm(s, side * 10.8, 52);
    blocks.push(solid(side * 10.8, 52, 1, 1, 5));
  }
  // Plant the edges, leaving the entire east-west sprint lane clear.
  for (const [x, z, len] of [[-27.5, 10.53, 7], [-30, 34, 9], [38, 36, 11], [46, 3, 5],
    [15, -10.21, 12],
    [-9, 56.71, 10], [9, 56.71, 10], [-30, 41, 12], [24, 41, 12], [43, 41, 12]] as const) {
    flowerBed(s.at(x, 0, z), len);
    blocks.push(solid(x, z, len, 1.44, 0.97));
  }
  for (const side of [-1, 1]) {
    const x = 14.85 * side;
    for (const z of [32, 41]) {
      flowerBed(s.at(x, 0, z, Math.PI / 2), 6);
      blocks.push(solid(x, z, 1.4, 6, 0.96));
    }
    for (const z of [23.75, 44.53]) {
      floor.box(GOLD, side * 6.68, 0.043, z, 8.26, 0.018, 0.22);
      floor.box(WHITE, side * 6.68, 0.043, z + 0.2, 8.26, 0.018, 0.16);
    }
    floor.box(0xe19e6c, side * 2.26, 0.041, 33.9, 0.12, 0.016, 20.2);
  }
  // Path to the first heist. The painted arrows don't point away from home on return.
  const arrows = new Scenery();
  for (let i = 0; i < 3; i++) for (const side of [-1, 1]) {
    arrows.box(0xffca18, -40.8 - 1.52 * i, 0.047, 20 + side * 0.47, 1.44, 0.06, 0.4, -side * Math.PI / 4);
  }
  const firstRoute = arrows.mesh('first_heist_route', false);
  group.add(firstRoute);
  const updateMarket = market(level, s, group);
  group.add(s.mesh('home_plaza'), floor.mesh('plaza_tiles', false), diamond);
  const showStarter = residences(level, group);
  const shortcut = gate(level, group, -40, -12.6, 0x28dffc);
  level.rebirthGate = { ...gate(level, group, 0, -12.6, 0xab55ff), requiredRebirths: 1 };
  return {
    group, showStarter,
    setLaserOpen(open: boolean) {
      shortcut.collider.enabled = shortcut.mesh.visible = !open;
    },
    update(t: number, headingOut: boolean) {
      updateMarket(t);
      firstRoute.visible = headingOut;
      diamond.rotation.y = t * 0.75;
      diamond.position.y = 5.52 + 0.23 * Math.sin(t * 2.1);
    },
  };
}
