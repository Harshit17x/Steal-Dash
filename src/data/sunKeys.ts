// Progress is a set of stable island ids, independent of order and rebirth.
export const SUN_KEYS = [
  { id: 'hub', name: 'Home Plaza', hint: 'Walk past the red cottage to the waterfront.', x: -35, z: 59.8, color: 0x21deac },
  { id: 'z1', name: 'Gold Bank', hint: 'Search beside the clock tower, behind the pillars.', x: -100, z: 5.9, color: 0xffa900 },
  { id: 'z2', name: 'Laser Hall', hint: 'Find the gap between the crane and the blue reactor.', x: -81.5, z: -45, color: 0x3acaff },
  { id: 'z3', name: 'Deep Vault', hint: 'Follow the left waterfall to the purple crystal.', x: -22, z: -59, color: 0xcb77ff },
] as const;

export type KeyId = typeof SUN_KEYS[number]['id'];

// The short diagonal to the last key cuts through the west spotlight,
// moving saw and the Warden's patrol. Prefer the open lane by the outer wall.
const vaultApproach = [{ x: -13, z: -44, r: 10, cost: 32 }, { x: -17, z: -52, r: 7.5, cost: 24 }];

export function keyAvoid(id: KeyId) {
  return id === 'z3' ? vaultApproach : [];
}

// The bridge is a safe place to watch the west patrol before entering.
export function patrolCrossing(player: { x: number; z: number }, warden: { x: number; z: number }) {
  return Math.abs(player.x) < 5 && player.z < -26 && player.z > -30 && warden.x < 3;
}

export function restoreKeys(raw: unknown): KeyId[] {
  return SUN_KEYS.filter(key => Array.isArray(raw) && raw.includes(key.id)).map(key => key.id);
}
