export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export type MutationType = 'normal' | 'golden' | 'diamond' | 'rainbow';

export interface MutationConfig {
  id: MutationType;
  label: string;
  multiplier: number;
  oddsWeight: number;
  color: string;
}

export interface RelicConfig {
  id: string;
  name: string;
  rarity: Rarity;
  meshName: string;
  baseCashPerSec: number;
  weight: number;
  zones: readonly (1 | 2 | 3)[];
  zoneWeights: Partial<Record<1 | 2 | 3, number>>;
}

export const RARITY_COLORS: Record<Rarity, string> = {
  common: '#b8c2cc',
  uncommon: '#4cd964',
  rare: '#2fa4ff',
  epic: '#b05bff',
  legendary: '#ffb020',
  mythic: '#ff3d9a',
};

export const RARITY_RANK: Record<Rarity, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
  mythic: 5,
};

export const MUTATIONS: Record<MutationType, MutationConfig> = {
  normal: { id: 'normal', label: 'Normal', multiplier: 1, oddsWeight: 86.5, color: '#e2e8f0' },
  golden: { id: 'golden', label: 'Golden', multiplier: 2, oddsWeight: 10.0, color: '#fde047' },
  diamond: { id: 'diamond', label: 'Diamond', multiplier: 4, oddsWeight: 3.0, color: '#7dd3fc' },
  rainbow: { id: 'rainbow', label: 'Rainbow', multiplier: 10, oddsWeight: 0.5, color: '#f472b6' },
};

export const RELICS: readonly RelicConfig[] = [
  {
    id: 'gold_bar',
    name: 'Gold Bar',
    rarity: 'common',
    meshName: 'relic_gold_bar',
    baseCashPerSec: 12,
    weight: 0.12,
    zones: [1],
    zoneWeights: { 1: 55 },
  },
  {
    id: 'jade_idol',
    name: 'Jade Idol',
    rarity: 'uncommon',
    meshName: 'relic_jade_idol',
    baseCashPerSec: 32,
    weight: 0.22,
    zones: [1, 2],
    zoneWeights: { 1: 32, 2: 20 },
  },
  {
    id: 'silver_crown',
    name: 'Silver Crown',
    rarity: 'rare',
    meshName: 'relic_silver_crown',
    baseCashPerSec: 75,
    weight: 0.30,
    zones: [1, 2],
    zoneWeights: { 1: 13, 2: 34 },
  },
  {
    id: 'cyber_core',
    name: 'Cyber Core',
    rarity: 'rare',
    meshName: 'relic_cyber_core',
    baseCashPerSec: 150,
    weight: 0.36,
    zones: [2],
    zoneWeights: { 2: 26 },
  },
  {
    id: 'ruby_chalice',
    name: 'Ruby Chalice',
    rarity: 'epic',
    meshName: 'relic_ruby_chalice',
    baseCashPerSec: 320,
    weight: 0.44,
    zones: [2, 3],
    zoneWeights: { 2: 14, 3: 24 },
  },
  {
    id: 'plasma_orb',
    name: 'Plasma Orb',
    rarity: 'epic',
    meshName: 'relic_plasma_orb',
    baseCashPerSec: 600,
    weight: 0.50,
    zones: [2, 3],
    zoneWeights: { 2: 6, 3: 30 },
  },
  {
    id: 'void_diamond',
    name: 'Void Diamond',
    rarity: 'legendary',
    meshName: 'relic_void_diamond',
    baseCashPerSec: 1400,
    weight: 0.58,
    zones: [3],
    zoneWeights: { 3: 24 },
  },
  {
    id: 'quantum_relic',
    name: 'Quantum Relic',
    rarity: 'legendary',
    meshName: 'relic_quantum_relic',
    baseCashPerSec: 2600,
    weight: 0.65,
    zones: [3],
    zoneWeights: { 3: 15 },
  },
  {
    id: 'mythic_egg',
    name: 'Mythic Egg',
    rarity: 'mythic',
    meshName: 'relic_mythic_egg',
    baseCashPerSec: 6500,
    weight: 0.72,
    zones: [3],
    zoneWeights: { 3: 7 },
  },
];

export const RELIC_BY_ID: Record<string, RelicConfig> = Object.fromEntries(
  RELICS.map((r) => [r.id, r])
);

export function getEffectiveCashPerSec(relicId: string, mutation: MutationType): number {
  const relic = RELIC_BY_ID[relicId];
  if (!relic) return 0;
  return relic.baseCashPerSec * MUTATIONS[mutation].multiplier;
}

export function isEpicOrHigher(rarity: Rarity): boolean {
  return RARITY_RANK[rarity] >= RARITY_RANK.epic;
}

export function isLegendaryOrHigher(rarity: Rarity): boolean {
  return RARITY_RANK[rarity] >= RARITY_RANK.legendary;
}

export function rollMutation(rng: () => number = Math.random, specialOddsMult = 1.0): MutationType {
  const order: MutationType[] = ['normal', 'golden', 'diamond', 'rainbow'];
  const weights: Record<MutationType, number> = {
    normal: MUTATIONS.normal.oddsWeight,
    golden: MUTATIONS.golden.oddsWeight * specialOddsMult,
    diamond: MUTATIONS.diamond.oddsWeight * specialOddsMult,
    rainbow: MUTATIONS.rainbow.oddsWeight * specialOddsMult,
  };
  const total = order.reduce((acc, k) => acc + weights[k], 0);
  let roll = rng() * total;
  for (const key of order) {
    roll -= weights[key];
    if (roll <= 0) return key;
  }
  return 'normal';
}

export function rollRelicForZone(zone: 1 | 2 | 3, rng: () => number = Math.random): RelicConfig {
  const candidates = RELICS.filter((r) => (r.zoneWeights[zone] ?? 0) > 0);
  const total = candidates.reduce((acc, r) => acc + (r.zoneWeights[zone] ?? 0), 0);
  let roll = rng() * total;
  for (const relic of candidates) {
    roll -= relic.zoneWeights[zone] ?? 0;
    if (roll <= 0) return relic;
  }
  return candidates[0] ?? RELICS[0]!;
}

/**
 * Distance-weighted relic selection (A8): deeper spawn pedestals farther from Hub
 * smoothly boost weights of rarer relics in that zone (up to +45%).
 */
export function rollRelicForZoneWeighted(
  zone: 1 | 2 | 3,
  distFromHub: number,
  rng: () => number = Math.random
): RelicConfig {
  const candidates = RELICS.filter((r) => (r.zoneWeights[zone] ?? 0) > 0);
  if (candidates.length === 0) return RELICS[0]!;
  const depthFactor = Math.max(0, Math.min(1, (distFromHub - 45) / 65));
  const minZoneRank = zone === 3 ? RARITY_RANK.legendary : zone === 2 ? RARITY_RANK.rare : RARITY_RANK.uncommon;
  const weights = candidates.map((r) => {
    const base = r.zoneWeights[zone] ?? 0;
    const bonus = RARITY_RANK[r.rarity] >= minZoneRank ? 1 + depthFactor * 0.45 : 1;
    return base * bonus;
  });
  const total = weights.reduce((acc, w) => acc + w, 0);
  let roll = rng() * total;
  for (let i = 0; i < candidates.length; i++) {
    roll -= weights[i]!;
    if (roll <= 0) return candidates[i]!;
  }
  return candidates[0]!;
}
