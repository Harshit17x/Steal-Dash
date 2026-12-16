import type { KeyId } from './sunKeys';
import { GUARDIANS } from './islandStages';

export type CosmeticCategory = 'shirt' | 'pants' | 'hat' | 'trail' | 'aura';

export interface CosmeticItemConfig {
  id: string;
  category: CosmeticCategory;
  name: string;
  cost: number;
  coinsCost?: number;
  island?: KeyId;
  hexColor?: number;
  cssColor?: string;
  meshName?: string | null;
  trailColor?: number | 'rainbow' | null;
  description: string;
}

export const SHIRT_COSMETICS: readonly CosmeticItemConfig[] = [
  {
    id: 'shirt_blue',
    category: 'shirt',
    name: 'Sky Runner',
    cost: 0,
    hexColor: 0x26b4ff,
    cssColor: '#26b4ff',
    description: 'Standard rookie heist hoodie.',
  },
  {
    id: 'shirt_crimson',
    category: 'shirt',
    name: 'Crimson Dash',
    cost: 250,
    hexColor: 0xff3b4e,
    cssColor: '#ff3b4e',
    description: 'Bold red jacket built for speed.',
  },
  {
    id: 'shirt_emerald',
    category: 'shirt',
    name: 'Mint Bandit',
    cost: 600,
    hexColor: 0x3ddc5f,
    cssColor: '#3ddc5f',
    description: 'Cash-green fleece for vault pros.',
  },
  {
    id: 'shirt_gold',
    category: 'shirt',
    name: 'Golden Fleece',
    cost: 2000,
    hexColor: 0xffc531,
    cssColor: '#ffc531',
    description: 'Shimmering gold heist jacket.',
  },
  {
    id: 'shirt_purple',
    category: 'shirt',
    name: 'Void Jacket',
    cost: 4500,
    hexColor: 0xa35bff,
    cssColor: '#a35bff',
    description: 'Deep Vault purple stealth gear.',
  },
];

export const PANTS_COSMETICS: readonly CosmeticItemConfig[] = [
  {
    id: 'pants_navy',
    category: 'pants',
    name: 'Classic Navy',
    cost: 0,
    hexColor: 0x2549a8,
    cssColor: '#2549a8',
    description: 'Durable navy heist jeans.',
  },
  {
    id: 'pants_charcoal',
    category: 'pants',
    name: 'Stealth Slate',
    cost: 250,
    hexColor: 0x334663,
    cssColor: '#334663',
    description: 'Dark slate tactical trousers.',
  },
  {
    id: 'pants_tan',
    category: 'pants',
    name: 'Cargo Khaki',
    cost: 600,
    hexColor: 0xd69e5c,
    cssColor: '#d69e5c',
    description: 'Extra pockets (purely stylish!).',
  },
  {
    id: 'pants_crimson',
    category: 'pants',
    name: 'Ruby Track',
    cost: 1800,
    hexColor: 0xc81d30,
    cssColor: '#c81d30',
    description: 'Racing red track pants.',
  },
];

export const HAT_COSMETICS: readonly CosmeticItemConfig[] = [
  {
    id: 'hat_beanie',
    category: 'hat',
    name: 'Thief Beanie',
    cost: 0,
    meshName: 'hat_beanie',
    cssColor: '#ff2e4c',
    description: 'Classic red knit heist beanie.',
  },
  {
    id: 'hat_none',
    category: 'hat',
    name: 'No Hat',
    cost: 0,
    meshName: null,
    cssColor: '#94a3b8',
    description: 'Let the breeze hit your block.',
  },
  {
    id: 'hat_cap',
    category: 'hat',
    name: 'Sky Cap',
    cost: 400,
    meshName: 'hat_cap',
    cssColor: '#2fa4ff',
    description: 'Sporty blue cap for sunny rooftops.',
  },
  {
    id: 'hat_tophat',
    category: 'hat',
    name: 'Dapper Top Hat',
    cost: 1500,
    meshName: 'hat_tophat',
    cssColor: '#1d2433',
    description: 'Steal relics like a gentleman.',
  },
  {
    id: 'hat_hood',
    category: 'hat',
    name: 'Cyber Cowl',
    cost: 2500,
    meshName: 'hat_hood',
    cssColor: '#a35bff',
    description: 'Neon-trimmed Laser Hall hood.',
  },
  {
    id: 'hat_crown',
    category: 'hat',
    name: 'Vault Crown',
    cost: 5000,
    meshName: 'hat_crown',
    cssColor: '#ffc531',
    description: 'Pure gold crown for top thieves.',
  },
];

export const TRAIL_COSMETICS: readonly CosmeticItemConfig[] = [
  {
    id: 'trail_none',
    category: 'trail',
    name: 'No Trail',
    cost: 0,
    trailColor: null,
    cssColor: '#94a3b8',
    description: 'Keep a low profile.',
  },
  {
    id: 'trail_dust',
    category: 'trail',
    name: 'Cloud Puffs',
    cost: 500,
    trailColor: 0xffffff,
    cssColor: '#e2e8f0',
    description: 'Crisp white puffs behind your boots.',
  },
  {
    id: 'trail_cyan',
    category: 'trail',
    name: 'Neon Sparks',
    cost: 1500,
    trailColor: 0x36e3ff,
    cssColor: '#36e3ff',
    description: 'Electric cyan laser trail.',
  },
  {
    id: 'trail_gold',
    category: 'trail',
    name: 'Gold Rush',
    cost: 4000,
    trailColor: 0xffc531,
    cssColor: '#ffc531',
    description: 'Leave golden sparkles everywhere you dash.',
  },
  {
    id: 'trail_rainbow',
    category: 'trail',
    name: 'Rainbow Surge',
    cost: 10000,
    trailColor: 'rainbow',
    cssColor: '#ff3d9a',
    description: 'Cycles vibrant prism colors as you sprint.',
  },
];

export const AURA_COSMETICS: readonly CosmeticItemConfig[] = [
  {
    id: 'aura_none',
    category: 'aura',
    name: 'No Aura',
    cost: 0,
    coinsCost: 0,
    cssColor: '#94a3b8',
    description: 'Remove the glow beneath your feet.',
  },
  {
    id: 'aura_emerald',
    category: 'aura',
    name: 'Mint Pulse',
    cost: 0,
    coinsCost: 40,
    hexColor: 0x3ddc5f,
    cssColor: '#3ddc5f',
    description: 'Clean emerald energy ring around your boots.',
  },
  {
    id: 'aura_cyan',
    category: 'aura',
    name: 'Volt Orbit',
    cost: 0,
    coinsCost: 85,
    hexColor: 0x36e3ff,
    cssColor: '#36e3ff',
    description: 'Crisp neon cyan runner halo.',
  },
  {
    id: 'aura_gold',
    category: 'aura',
    name: 'Gilded Halo',
    cost: 0,
    coinsCost: 150,
    hexColor: 0xffc531,
    cssColor: '#ffc531',
    description: 'Vault-grade golden shimmer ring.',
  },
  {
    id: 'aura_flame',
    category: 'aura',
    name: 'Solar Flare',
    cost: 0,
    coinsCost: 240,
    hexColor: 0xff5a36,
    cssColor: '#ff5a36',
    description: 'Fiery ember orbit that turns heads in Gold Bank.',
  },
  {
    id: 'aura_violet',
    category: 'aura',
    name: 'Void Nebula',
    cost: 0,
    coinsCost: 360,
    hexColor: 0xa855f7,
    cssColor: '#a855f7',
    description: 'Deep Vault amethyst energy ring.',
  },
  {
    id: 'aura_solstice', name: 'Solstice', category: 'aura', cost: 0,
    hexColor: 0xff852a, cssColor: '#ff852a', description: 'Sun Lynx week · Complete all three heists.',
  },
  {
    id: 'aura_eclipse', name: 'Eclipse', category: 'aura', cost: 0,
    hexColor: 0x7677ff, cssColor: '#7677ff', description: 'Lunar Owl week · Complete all three heists.',
  },
  {
    id: GUARDIANS.hub.aura, name:'Pearl Tide', category:'aura', cost:0, island:'hub',
    hexColor:0xff94bb, cssColor:'#ff94bb', description:'Escape Pearl Run to wear a circle of sea pearls.',
  },
  {
    id: GUARDIANS.z1.aura, name:'Mint Mark', category:'aura', cost:0, island:'z1',
    hexColor:0xf69316, cssColor:'#f69316', description:'Escape The Exact Take to orbit gold bars.',
  },
  {
    id: GUARDIANS.z2.aura, name:'Volt Loop', category:'aura', cost:0, island:'z2',
    hexColor:0x13eeef, cssColor:'#13eeef', description:'Escape Circuit Breaker to wear electric arcs.',
  },
  {
    id: GUARDIANS.z3.aura, name:'Veil Wisp', category:'aura', cost:0, island:'z3',
    hexColor:0xcb6aff, cssColor:'#cb6aff', description:'Escape Phantom Archive to summon violet crystals.',
  },
  {
    id: 'aura_prism',
    category: 'aura',
    name: 'Prism Crown',
    cost: 0,
    coinsCost: 520,
    hexColor: 0xff3d9a,
    cssColor: '#ff3d9a',
    description: 'Vivid magenta prism ring for master raiders.',
  },
];

export const ALL_COSMETICS: readonly CosmeticItemConfig[] = [
  ...SHIRT_COSMETICS,
  ...PANTS_COSMETICS,
  ...HAT_COSMETICS,
  ...TRAIL_COSMETICS,
  ...AURA_COSMETICS,
];

export const COSMETIC_BY_ID: Record<string, CosmeticItemConfig> = Object.fromEntries(
  ALL_COSMETICS.map((c) => [c.id, c])
);

export const DEFAULT_UNLOCKED_COSMETICS = [
  'shirt_blue',
  'pants_navy',
  'hat_beanie',
  'hat_none',
  'trail_none',
  'aura_none',
];
