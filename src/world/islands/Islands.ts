import type { LoadedLevel, ZoneId } from '../LevelLoader';
import { Scenery } from './Scenery';
import { homePlaza } from './HomePlaza';
import { goldBank } from './GoldBank';
import { laserHall } from './LaserHall';
import { deepVault } from './DeepVault';
import { escapeTunnels } from './HeistRoutes';
import { ocean } from './Ocean';

/** Install the island landmarks and collision volumes before gameplay systems bind to the arena. */
export function buildIslands(level: LoadedLevel) {
  const plaza = homePlaza(level);
  const updateOcean = ocean(level.arenaGroup);
  const bank = new Scenery(), hall = new Scenery(), citadel = new Scenery(), tunnels = new Scenery();
  goldBank(bank, level);
  const swingPendulum = laserHall(hall, level);
  deepVault(citadel, level);
  escapeTunnels(tunnels);
  const landmarks = {
    hub: plaza.group,
    z1: bank.mesh('gold_bank'),
    z2: hall.mesh('laser_hall'),
    z3: citadel.mesh('deep_vault'),
  };
  level.arenaGroup.add(landmarks.z1, landmarks.z2, landmarks.z3, tunnels.mesh('escape_tunnels'));
  const bankWalls = level.arenaGroup.getObjectByName('island_z1');
  const setOverview = (zone: ZoneId | null) => {
    for (const [id, group] of Object.entries(landmarks)) group.visible = !zone || zone === id;
    // The bank's north wall and the southern Laser Hall courses share a boundary.
    if (bankWalls) bankWalls.visible = zone !== 'z2';
  };
  return { plaza, updateOcean, swingPendulum, setOverview };
}
