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
    targetZone: 2,
    speedMultiplier: 0.90,
    petId: 'mint_kitty',
    isVip: false,
  },
  {
    id: 'bot_4',
    gamertag: 'CyberNibbler',
    rivalBaseId: 'rival_base_4',
    shirtHex: 0xec4899,
    pantsHex: 0x1e293b,
    hatHex: 0xfbbf24,
    targetZone: 3,
    speedMultiplier: 0.96,
    petId: 'cyber_falcon',
    isVip: false,
  },
  {
    id: 'bot_5',
    gamertag: 'Jetstream',
    rivalBaseId: 'rival_base_5',
    shirtHex: 0x0284c7,
    pantsHex: 0x243c61,
    hatHex: 0xfbbf24,
    targetZone: 1,
    speedMultiplier: 0.94,
    petId: null,
    isVip: false,
  },
  {
    id: 'bot_6',
    gamertag: 'PearlRunner',
    rivalBaseId: 'rival_base_6',
    shirtHex: 0xef5466,
    pantsHex: 0x3f2972,
    hatHex: 0x26dbde,
    targetZone: 2,
    speedMultiplier: 0.98,
    petId: null,
    isVip: false,
  },
];
