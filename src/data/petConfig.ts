import type { Rarity } from './lootConfig';

export type EggTierId = 'common' | 'rare' | 'mythic';
export type PetVariant = 'normal' | 'golden' | 'diamond' | 'rainbow';

export interface PetConfig {
  id: string;
  name: string;
  rarity: Rarity;
  meshName: string;
  incomeBonus: number; // e.g. 0.08 = +8%
  speedBonus: number;  // e.g. 0.04 = +4%
  perkLabel: string;
  magnetBonus?: number;
  jumpBonus?: number;
  carryBonus?: number;
  wardenStealth?: number;
  relicRadar?: boolean;
  weekly?: boolean;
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

export const VARIANT_MULTIPLIER: Record<PetVariant, number> = {
  normal: 1,
  golden: 2,
  diamond: 2.5,
  rainbow: 3.5,
};

export function rollPetVariant(rng: () => number = Math.random): PetVariant {
  const r = rng();
  if (r < 0.015) return 'rainbow';
  if (r < 0.055) return 'diamond';
  if (r < 0.14) return 'golden';
  return 'normal';
}

export const PETS: readonly PetConfig[] = [
  {
    id: 'blocky_pup',
    name: 'Blocky Pup',
    rarity: 'common',
    meshName: 'pet_cub',
    incomeBonus: 0.08,
    speedBonus: 0.04,
    perkLabel: '+Coin Magnet Radius',
    magnetBonus: 2.0,
    accentColor: '#fb923c',
  },
  {
    id: 'mint_kitty',
    name: 'Mint Kitty',
    rarity: 'uncommon',
    meshName: 'pet_kitty',
    incomeBonus: 0.14,
    speedBonus: 0.05,
    perkLabel: '+5% Walk Speed',
    accentColor: '#34d399',
  },
  {
    id: 'spark_drone',
    name: 'Spark Drone',
    rarity: 'rare',
    meshName: 'pet_drone',
    incomeBonus: 0.22,
    speedBonus: 0.08,
    perkLabel: 'Relic Finder Arrow',
    relicRadar: true,
    accentColor: '#06b6d4',
  },
  {
    id: 'cyber_falcon',
    name: 'Cyber Falcon',
    rarity: 'epic',
    meshName: 'pet_falcon',
    incomeBonus: 0.35,
    speedBonus: 0.11,
    perkLabel: '+12% Jump Reach',
    jumpBonus: 0.12,
    accentColor: '#a855f7',
  },
  {
    id: 'ember_drake',
    name: 'Ember Drake',
    rarity: 'legendary',
    meshName: 'pet_drake',
    incomeBonus: 0.55,
    speedBonus: 0.14,
    perkLabel: '+20% Carry Strength',
    carryBonus: 0.20,
    accentColor: '#ef4444',
  },
  {
    id: 'void_wyrm',
    name: 'Void Wyrm',
    rarity: 'legendary',
    meshName: 'pet_wyrm',
    incomeBonus: 0.75,
    speedBonus: 0.16,
    perkLabel: '-25% Warden Range',
    wardenStealth: 0.25,
    accentColor: '#f43f5e',
  },
  {
    id: 'sun_lynx', name: 'Sun Lynx', weekly: true, rarity: 'legendary',
    meshName: 'pet_kitty', accentColor: '#ff9e31',
    incomeBonus: .32, speedBonus: .08, carryBonus: .15, perkLabel: '+15% carry strength',
  },
  {
    id: 'lunar_owl', name: 'Lunar Owl', weekly: true, rarity: 'legendary',
    meshName: 'pet_falcon', accentColor: '#8585ff',
    incomeBonus: .34, speedBonus: .07, wardenStealth: .18, perkLabel: '18% less visible to Warden',
  },
  {
    id: 'glitch_hydra',
    name: 'Glitch Hydra',
    rarity: 'mythic',
    meshName: 'pet_hydra',
    incomeBonus: 1.30,
    speedBonus: 0.22,
    perkLabel: '+130% Cash/s Boost',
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
