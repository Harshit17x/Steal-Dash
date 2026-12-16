import { AQUA, GOLD, Scenery, solid, WHITE } from './Scenery';
import type { LoadedLevel } from '../LevelLoader';
import { entryArch } from './HeistRoutes';

const steel = 0x344764;
const dark = 0x1c2940;

function reactor(s: Scenery, tint: number) {
  s.box(steel, 0, 5.4, -1.4, 17, 10.8, 3.3);
  s.disc(dark, 0, 4.66, 0.39, 6.18, 0.61, 8);
  s.disc(tint, 0, 4.66, 0.75, 5.52, 0.45, 8);
  s.disc(0x142335, 0, 4.66, 1.03, 5.1, 0.55, 8);
  for (const sign of [-1, 1]) {
    s.box(dark, sign * 7.41, 5.44, 0.36, 2.18, 11.81, 1.35);
    for (let i = 0; i < 4; i++) s.box(tint, sign * 7.41, 7.21 + i, 1.12, 1.52, 0.42, 0.18);
    s.box(GOLD, sign * 7.41, 1, 1.09, 2.18, 0.68, 0.36);
  }
  s.drum(steel, 0, 0.68, 1.45, 2.98, 1.35, 8);
  s.drum(tint, 0, 1.46, 1.45, 2.79, 0.24, 8);
  if (tint === AQUA) {
    s.drum(tint, 0, 4.22, 1.45, 1.88, 5.53, 8);
    for (const x of [-1.34, 1.34]) s.box(steel, x, 4.11, 2.71, 0.42, 5, 0.54);
    s.box(WHITE, 0, 4.38, 3.35, 0.62, 3.52, 0.14);
    s.drum(steel, 0, 6.89, 1.45, 2.55, 0.74, 8);
  } else s.gem(0, 5.21, 2, 2.55, tint, 0xff899a);
}

export function laserHall(s: Scenery, level: LoadedLevel) {
  entryArch(s.at(-78, 0, -16.5), AQUA, dark, 6.25);
  reactor(s.at(-78, 0, -55), AQUA);
  reactor(s.at(-50, 0, -55), 0xff1d4e);
  for (const x of [-78, -50]) level.staticColliders.push(solid(x, -53.8, 6, 4.55, 8));
  // The hoist is directly above the existing moving platform.
  const crane = s.at(-90, 0, -38);
  crane.drum(dark, 0, 1, 0, 2.2, 2, 8);
  level.staticColliders.push(solid(-90, -38, 3, 4, 14));
  for (const sign of [-1, 1]) {
    for (const z of [-1, 1]) crane.box(GOLD, sign, 7.6, z, 0.49, 15.2, 0.49);
    for (let j = 0; j < 5; j++) crane.box(GOLD, 0, 2.43 + j * 2.43, sign, 0.36, 3.12, 0.36, 0, 0, j % 2 ? 0.68 : -0.68);
    crane.box(GOLD, 12, 16.5 + sign, 0, 32, 0.5, 2.2);
    for (let i = 0; i < 12; i++) crane.box(GOLD, -3 + 2.63 * i, 16.5, sign, 0.34, 3.38, 0.32, 0, 0, i % 2 ? 0.91 : -0.91);
  }
  crane.box(GOLD, 0, 14, 0, 4.26, 3.5, 3.6);
  crane.box(dark, 0, 14.1, 0, 4.39, 2.24, 3.78);
  crane.box(AQUA, 0, 14.67, 1.94, 3.5, 0.65, 0.16);
  for (const x of [-64, -62]) s.box(dark, x, 12, -38, 0.12, 7, 0.12);
  s.box(GOLD, -63, 8.61, -38, 3.1, 1.05, 2);
  for (let j = 0; j < 4; j++) s.box(dark, -64 + j * 0.7, 8.61, -36.96, 0.32, 1.11, 0.14, 0, 0, -0.49);

  // The swinging weight traverses the eastern approach, clear of the entry doors.
  for (const x of [-53, -39]) {
    s.box(steel, x, 6.83, -34, 1.29, 13.66, 1.46);
    s.box(GOLD, x, 1, -34, 1.57, 2, 1.72);
    level.staticColliders.push(solid(x, -34, 1.48, 1.62, 14));
  }
  s.box(steel, -46, 13.62, -34, 15.44, 1.4, 1.36);
  s.box(GOLD, -46, 13.62, -34, 3.2, 1.94, 2.31);
  const arm = new Scenery();
  arm.drum(steel, 0, -5, 0, 0.32, 10, 8);
  arm.rock(dark, 0, -11.35, 0, 2.13, 2.13, 2.13);
  arm.drum(GOLD, 0, -11.35, 0, 2.06, 0.72, 12, 1, 0, -0.52);
  arm.drum(GOLD, 0, -9.67, 0, 0.84, 0.74, 8);
  const pendulum = arm.mesh('laser_pendulum');
  pendulum.position.set(-46, 13.62, -34);
  level.arenaGroup.add(pendulum);
  return (t: number, p: {x: number; y: number; z: number}) => {
    const a = Math.sin(t * 1.63) * 0.65;
    pendulum.rotation.z = a;
    const dx = p.x - (-46 + Math.sin(a) * 11.35);
    const dy = p.y + 1 - (13.62 - Math.cos(a) * 11.35);
    const dz = p.z + 34;
    return dx * dx + dy * dy + dz * dz < 2.25 ** 2;
  };
}
