export interface TycoonPadConfig {
  id: string;
  label: string;
  cost: number;
  prerequisites: readonly string[];
  unlocksPedestalIndex?: number;
  carryUpgradeBonus?: number;
  unlocksLaunchPad?: boolean;
  description: string;
}

export const TOTAL_PEDESTAL_SLOTS = 8;

export const TYCOON_PADS: readonly TycoonPadConfig[] = [
  {
    id: 'pad_ped2',
    label: 'Pedestal #2',
    cost: 180,
    prerequisites: [],
    unlocksPedestalIndex: 1,
    description: 'Adds a 2nd relic pedestal to your base.',
  },
  {
    id: 'pad_ped3',
    label: 'Pedestal #3',
    cost: 350,
    prerequisites: ['pad_ped2'],
    unlocksPedestalIndex: 2,
    description: 'Adds a 3rd relic pedestal to your base.',
  },
  {
    id: 'pad_walls',
    label: 'Vault Perimeter',
    cost: 600,
    prerequisites: ['pad_ped2'],
    description: 'Builds fortified neon walls around your base.',
  },
  {
    id: 'pad_carry1',
    label: 'Exo-Gloves',
    cost: 1200,
    prerequisites: ['pad_ped3'],
    carryUpgradeBonus: 0.25,
    description: 'Reduces heavy loot slowdown by 25%.',
  },
  {
    id: 'pad_ped4',
    label: 'Pedestal #4',
    cost: 2200,
    prerequisites: ['pad_ped3'],
    unlocksPedestalIndex: 3,
    description: 'Adds a 4th relic pedestal to your base.',
  },
  {
    id: 'pad_ped5',
    label: 'Pedestal #5',
    cost: 4500,
    prerequisites: ['pad_ped4'],
    unlocksPedestalIndex: 4,
    description: 'Adds a 5th relic pedestal to your base.',
  },
  {
    id: 'pad_floor2',
    label: '2nd Floor Deck',
    cost: 8500,
    prerequisites: ['pad_walls', 'pad_ped4'],
    description: 'Constructs an upper penthouse vault deck with stairs.',
  },
  {
    id: 'pad_launch',
    label: 'Vault Launch Pad',
    cost: 14000,
    prerequisites: ['pad_walls'],
    unlocksLaunchPad: true,
    description: 'Catapults you high over Zone 1 toward Zone 2.',
  },
  {
    id: 'pad_ped6',
    label: 'Pedestal #6',
    cost: 22000,
    prerequisites: ['pad_ped5'],
    unlocksPedestalIndex: 5,
    description: 'Adds a 6th ground-floor relic pedestal.',
  },
  {
    id: 'pad_carry2',
    label: 'Grav-Harness',
    cost: 38000,
    prerequisites: ['pad_carry1', 'pad_ped5'],
    carryUpgradeBonus: 0.30,
    description: 'Reduces heavy loot slowdown by an extra 30%.',
  },
  {
    id: 'pad_ped7',
    label: 'Sky Pedestal #7',
    cost: 65000,
    prerequisites: ['pad_floor2', 'pad_ped6'],
    unlocksPedestalIndex: 6,
    description: 'Unlocks upper-deck pedestal #7.',
  },
  {
    id: 'pad_ped8',
    label: 'Master Pedestal #8',
    cost: 120000,
    prerequisites: ['pad_ped7'],
    unlocksPedestalIndex: 7,
    description: 'Unlocks the golden master pedestal #8.',
  },
];

export const TYCOON_PAD_BY_ID: Record<string, TycoonPadConfig> = Object.fromEntries(
  TYCOON_PADS.map((p) => [p.id, p])
);

export function getCarryUpgradeFromPads(unlockedPads: readonly string[]): number {
  let total = 0;
  for (const padId of unlockedPads) {
    total += TYCOON_PAD_BY_ID[padId]?.carryUpgradeBonus ?? 0;
  }
  return Math.min(0.85, total);
}

export function getUnlockedPedestalIndices(unlockedPads: readonly string[]): Set<number> {
  const set = new Set<number>([0]); // pedestal_1 always unlocked
  for (const padId of unlockedPads) {
    const idx = TYCOON_PAD_BY_ID[padId]?.unlocksPedestalIndex;
    if (typeof idx === 'number') {
      set.add(idx);
    }
  }
  return set;
}

export function isPadAvailable(padId: string, unlockedPads: readonly string[]): boolean {
  const pad = TYCOON_PAD_BY_ID[padId];
  if (!pad) return false;
  if (unlockedPads.includes(padId)) return false;
  return pad.prerequisites.every((req) => unlockedPads.includes(req));
}

export function getNextRebirthCost(rebirths: number): number {
  return Math.round(50_000 * Math.pow(2.4, rebirths));
}

export function getRebirthMultiplier(rebirths: number): number {
  return 1 + rebirths * 0.5;
}
