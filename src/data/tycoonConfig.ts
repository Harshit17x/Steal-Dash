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

export interface PlotExpansionConfig {
  stage: 1 | 2 | 3;
  padId: string;
  label: string;
  cost: number;
  unlocksPedestalIndices: readonly [number, number];
  description: string;
}

export const PLOT_EXPANSIONS: readonly PlotExpansionConfig[] = [
  {
    stage: 1,
    padId: 'pad_plot1',
    label: 'Expand Plot I',
    cost: 12_000,
    unlocksPedestalIndices: [8, 9],
    description: 'Widens your vault yard and adds Pedestals #9 & #10.',
  },
  {
    stage: 2,
    padId: 'pad_plot2',
    label: 'Expand Plot II',
    cost: 110_000,
    unlocksPedestalIndices: [10, 11],
    description: 'Expands wing fencing and adds Pedestals #11 & #12.',
  },
  {
    stage: 3,
    padId: 'pad_plot3',
    label: 'Expand Plot III',
    cost: 650_000,
    unlocksPedestalIndices: [12, 13],
    description: 'Unlocks the Grand Estate perimeter and Pedestals #13 & #14.',
  },
];

export const PLOT_EXPANSION_BY_PAD_ID: Record<string, PlotExpansionConfig> = Object.fromEntries(
  PLOT_EXPANSIONS.map((p) => [p.padId, p])
);

// V3 balance pass (2026-12-05): pad costs, rebirth curve, speed costs and zone
// gates (data/zoneAccessConfig.ts) were tuned with the C4 economy simulator for
// a 45–60 min first rebirth. Re-check any change with:
//   BALANCE_GATE=1 npx vitest run tests/advancedEconomySim.test.ts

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
    cost: 1_700,
    prerequisites: ['pad_ped2'],
    unlocksPedestalIndex: 2,
    description: 'Adds a 3rd relic pedestal to your base.',
  },
  {
    id: 'pad_walls',
    label: 'Vault Perimeter',
    cost: 3_400,
    prerequisites: ['pad_ped2'],
    description: 'Builds fortified neon walls around your base.',
  },
  {
    id: 'pad_carry1',
    label: 'Exo-Gloves',
    cost: 7_700,
    prerequisites: ['pad_ped3'],
    carryUpgradeBonus: 0.25,
    description: 'Reduces heavy loot slowdown by 25%.',
  },
  {
    id: 'pad_ped4',
    label: 'Pedestal #4',
    cost: 16_000,
    prerequisites: ['pad_ped3'],
    unlocksPedestalIndex: 3,
    description: 'Adds a 4th relic pedestal to your base.',
  },
  {
    id: 'pad_ped5',
    label: 'Pedestal #5',
    cost: 36_000,
    prerequisites: ['pad_ped4'],
    unlocksPedestalIndex: 4,
    description: 'Adds a 5th relic pedestal to your base.',
  },
  {
    id: 'pad_floor2',
    label: '2nd Floor Deck',
    cost: 75_000,
    prerequisites: ['pad_walls', 'pad_ped4'],
    description: 'Constructs an upper penthouse vault deck with stairs.',
  },
  {
    id: 'pad_launch',
    label: 'Vault Launch Pad',
    cost: 135_000,
    prerequisites: ['pad_walls'],
    unlocksLaunchPad: true,
    description: 'Catapults you high over Zone 1 toward Zone 2.',
  },
  {
    id: 'pad_ped6',
    label: 'Pedestal #6',
    cost: 230_000,
    prerequisites: ['pad_ped5'],
    unlocksPedestalIndex: 5,
    description: 'Adds a 6th ground-floor relic pedestal.',
  },
  {
    id: 'pad_carry2',
    label: 'Grav-Harness',
    cost: 425_000,
    prerequisites: ['pad_carry1', 'pad_ped5'],
    carryUpgradeBonus: 0.30,
    description: 'Reduces heavy loot slowdown by an extra 30%.',
  },
  {
    id: 'pad_ped7',
    label: 'Sky Pedestal #7',
    cost: 780_000,
    prerequisites: ['pad_floor2', 'pad_ped6'],
    unlocksPedestalIndex: 6,
    description: 'Unlocks upper-deck pedestal #7.',
  },
  {
    id: 'pad_ped8',
    label: 'Master Pedestal #8',
    cost: 1_550_000,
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

export function getUnlockedPedestalIndices(
  unlockedPads: readonly string[],
  plotStage = 0
): Set<number> {
  const set = new Set<number>([0]); // pedestal_1 always unlocked
  for (const padId of unlockedPads) {
    const idx = TYCOON_PAD_BY_ID[padId]?.unlocksPedestalIndex;
    if (typeof idx === 'number') {
      set.add(idx);
    }
  }
  for (const exp of PLOT_EXPANSIONS) {
    if (plotStage >= exp.stage) {
      set.add(exp.unlocksPedestalIndices[0]);
      set.add(exp.unlocksPedestalIndices[1]);
    }
  }
  return set;
}

export function getNextPlotExpansion(plotStage: number): PlotExpansionConfig | null {
  return PLOT_EXPANSIONS.find((p) => p.stage === plotStage + 1) ?? null;
}

export const PAD_HOLD_SECONDS = .45;

/** The first deposit covers any shortfall on the tutorial pad once. */
export function firstHeistBonus(cash:number, cost=TYCOON_PAD_BY_ID.pad_ped2!.cost):number {
  return Math.max(0,cost-cash);
}

export function isPadAvailable(padId: string, unlockedPads: readonly string[]): boolean {
  const pad = TYCOON_PAD_BY_ID[padId];
  if (!pad) return false;
  if (unlockedPads.includes(padId)) return false;
  return pad.prerequisites.every((req) => unlockedPads.includes(req));
}

export function getNextRebirthCost(rebirths: number): number {
  // 1.6M, 6.4M, 25.6M … (V4: ×4 per rebirth, was ×8). First rebirth ≈ 50 min.
  // ×8 left 5–7 h with nothing to buy after the 4th rebirth (EconomySim, V4 D1);
  // the permanent Vault-House now carries the long tail between rebirths.
  return Math.round(1_600_000 * Math.pow(4, rebirths));
}

export function getRebirthMultiplier(rebirths: number): number {
  return 1 + rebirths * 0.5;
}
