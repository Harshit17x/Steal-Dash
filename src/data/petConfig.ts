import type { Rarity } from './lootConfig';

export type EggTierId = 'common' | 'rare' | 'mythic';

export interface PetConfig {
  id: string;
  name: string;
  rarity: Rarity;
  meshName: string;
  incomeBonus: number; // e.g. 0.08 = +8%
  speedBonus: number;  // e.g. 0.04 = +4%
  accentColor: string;
}

export interface EggTierConfig {
  id: EggTierId;
  name: string;
  cost: number;
  accentColor: string;
  dropTable: readonly { petId: string; weight: number }[];
}

export const MAX_EQUIPPED_PETS = 3;
export const GOLDEN_FUSION_COST_COUNT = 3;
export const GOLDEN_PET_MULTIPLIER = 2;

export const PETS: readonly PetConfig[] = [
  {
    id: 'blocky_pup',
    name: 'Blocky Pup',
    rarity: 'common',
    meshName: 'pet_cub',
    incomeBonus: 0.08,
    speedBonus: 0.04,
    accentColor: '#fb923c',
  },
  {
    id: 'mint_kitty',
    name: 'Mint Kitty',
    rarity: 'uncommon',
    meshName: 'pet_cub',
    incomeBonus: 0.14,
    speedBonus: 0.06,
    accentColor: '#34d399',
  },
  {
    id: 'spark_drone',
    name: 'Spark Drone',
    rarity: 'rare',
    meshName: 'pet_drone',
    incomeBonus: 0.22,
    speedBonus: 0.08,
    accentColor: '#06b6d4',
  },
  {
    id: 'cyber_falcon',
    name: 'Cyber Falcon',
    rarity: 'epic',
    meshName: 'pet_drone',
    incomeBonus: 0.35,
    speedBonus: 0.11,
    accentColor: '#a855f7',
  },
  {
    id: 'ember_drake',
    name: 'Ember Drake',
    rarity: 'legendary',
    meshName: 'pet_dragon',
    incomeBonus: 0.55,
    speedBonus: 0.14,
    accentColor: '#ef4444',
  },
  {
    id: 'void_wyrm',
    name: 'Void Wyrm',
    rarity: 'legendary',
    meshName: 'pet_dragon',
    incomeBonus: 0.75,
    speedBonus: 0.16,
    accentColor: '#f43f5e',
  },
  {
    id: 'glitch_hydra',
    name: 'Glitch Hydra',
    rarity: 'mythic',
    meshName: 'pet_hydra',
    incomeBonus: 1.30,
    speedBonus: 0.22,
    accentColor: '#c026d3',
  },
];

export const PET_BY_ID: Record<string, PetConfig> = Object.fromEntries(
  PETS.map((p) => [p.id, p])
);

export const EGG_TIERS: Record<EggTierId, EggTierConfig> = {
  common: {
    id: 'common',
    name: 'Vault Egg',
    cost: 500,
    accentColor: '#facc15',
    dropTable: [
      { petId: 'blocky_pup', weight: 58 },
      { petId: 'mint_kitty', weight: 30 },
      { petId: 'spark_drone', weight: 12 },
    ],
  },
  rare: {
    id: 'rare',
    name: 'Cyber Egg',
    cost: 8000,
    accentColor: '#3b82f6',
    dropTable: [
      { petId: 'spark_drone', weight: 48 },
      { petId: 'cyber_falcon', weight: 38 },
      { petId: 'ember_drake', weight: 14 },
    ],
  },
  mythic: {
    id: 'mythic',
    name: 'Mythic Egg',
    cost: 75000,
    accentColor: '#22d3ee',
    dropTable: [
      { petId: 'ember_drake', weight: 52 },
      { petId: 'void_wyrm', weight: 34 },
      { petId: 'glitch_hydra', weight: 14 },
    ],
  },
};

export function rollPetFromEgg(tier: EggTierId, rng: () => number = Math.random): PetConfig {
  const table = EGG_TIERS[tier].dropTable;
  const total = table.reduce((acc, row) => acc + row.weight, 0);
  let roll = rng() * total;
  for (const row of table) {
    roll -= row.weight;
    if (roll <= 0) {
      return PET_BY_ID[row.petId] ?? PETS[0]!;
    }
  }
  return PET_BY_ID[table[0]!.petId] ?? PETS[0]!;
}
