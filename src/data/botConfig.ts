export interface BotProfile {
  id: string;
  gamertag: string;
  rivalBaseId: string;
  shirtHex: number;
  pantsHex: number;
  hatHex: number;
  targetZone: 1 | 2 | 3;
  speedMultiplier: number;
  petId: string | null;
  isVip: boolean;
}

export const LOBBY_BOT_PROFILES: readonly BotProfile[] = [
  {
    id: 'bot_vip',
    gamertag: 'VaultKing_VIP',
    rivalBaseId: 'rival_base_vip',
    shirtHex: 0xfbbf24,
    pantsHex: 0x3b0764,
    hatHex: 0xffc531,
    targetZone: 3,
    speedMultiplier: 1.05,
    petId: 'glitch_hydra',
    isVip: true,
  },
  {
    id: 'bot_1',
    gamertag: 'VaultFox_99',
    rivalBaseId: 'rival_base_1',
    shirtHex: 0x14b8a6,
    pantsHex: 0x1e293b,
    hatHex: 0xff3b4e,
    targetZone: 1,
    speedMultiplier: 0.85,
    petId: 'blocky_pup',
    isVip: false,
  },
  {
    id: 'bot_2',
    gamertag: 'LaserDash',
    rivalBaseId: 'rival_base_2',
    shirtHex: 0x8b5cf6,
    pantsHex: 0x0f172a,
    hatHex: 0x2fa4ff,
    targetZone: 2,
    speedMultiplier: 0.92,
    petId: 'spark_drone',
    isVip: false,
  },
  {
    id: 'bot_3',
    gamertag: 'PixelBandit',
    rivalBaseId: 'rival_base_3',
    shirtHex: 0xf97316,
    pantsHex: 0x1e3a8a,
    hatHex: 0x3ddc5f,
    targetZone: 1,
    speedMultiplier: 0.82,
    petId: null,
    isVip: false,
  },
  {
    id: 'bot_4',
    gamertag: 'NeonRunner',
    rivalBaseId: 'rival_base_4',
    shirtHex: 0xec4899,
    pantsHex: 0x334155,
    hatHex: 0xa35bff,
    targetZone: 2,
    speedMultiplier: 0.95,
    petId: 'cyber_falcon',
    isVip: false,
  },
  {
    id: 'bot_5',
    gamertag: 'GoldSkipper',
    rivalBaseId: 'rival_base_5',
    shirtHex: 0x84cc16,
    pantsHex: 0x1e293b,
    hatHex: 0xffc531,
    targetZone: 3,
    speedMultiplier: 0.98,
    petId: 'ember_drake',
    isVip: false,
  },
  {
    id: 'bot_6',
    gamertag: 'MintPanda',
    rivalBaseId: 'rival_base_6',
    shirtHex: 0x38bdf8,
    pantsHex: 0x1e3a8a,
    hatHex: 0xff5ca8,
    targetZone: 1,
    speedMultiplier: 0.88,
    petId: 'mint_kitty',
    isVip: false,
  },
  {
    id: 'bot_7',
    gamertag: 'TurboCrate',
    rivalBaseId: 'rival_base_7',
    shirtHex: 0xef4444,
    pantsHex: 0x0f172a,
    hatHex: 0x20d4be,
    targetZone: 2,
    speedMultiplier: 0.91,
    petId: 'spark_drone',
    isVip: false,
  },
];
