export type QuestKind =
  | 'place_relic'
  | 'buy_pad'
  | 'pickup_z1'
  | 'pickup_z2'
  | 'pickup_z3'
  | 'hatch_egg'
  | 'use_gadget'
  | 'place_rare'
  | 'place_epic'
  | 'fuse_pet'
  | 'escape_warden'
  | 'rebirth';

export interface QuestConfig {
  id: string;
  title: string;
  description: string;
  kind: QuestKind;
  target: number;
  rewardCash: number;
}

export const QUEST_CATALOG: readonly QuestConfig[] = [
  {
    id: 'q_place_1',
    title: 'First Score',
    description: 'Place a relic on a base pedestal.',
    kind: 'place_relic',
    target: 1,
    rewardCash: 75,
  },
  {
    id: 'q_buy_pad_1',
    title: 'Base Builder',
    description: 'Buy any glowing upgrade pad at your base.',
    kind: 'buy_pad',
    target: 1,
    rewardCash: 120,
  },
  {
    id: 'q_z1_2',
    title: 'Lobby Dash',
    description: 'Grab 2 relics from The Lobby.',
    kind: 'pickup_z1',
    target: 2,
    rewardCash: 180,
  },
  {
    id: 'q_z2_1',
    title: 'Into Laser Hall',
    description: 'Steal a relic from Laser Hall (Zone 2).',
    kind: 'pickup_z2',
    target: 1,
    rewardCash: 450,
  },
  {
    id: 'q_hatch_1',
    title: 'New Partner',
    description: 'Hatch an egg in Home Plaza.',
    kind: 'hatch_egg',
    target: 1,
    rewardCash: 550,
  },
  {
    id: 'q_gadget_2',
    title: 'Tech Thief',
    description: 'Use an equipped gadget twice.',
    kind: 'use_gadget',
    target: 2,
    rewardCash: 700,
  },
  {
    id: 'q_rare_1',
    title: 'Blue Ribbon',
    description: 'Place a Rare or higher relic.',
    kind: 'place_rare',
    target: 1,
    rewardCash: 1000,
  },
  {
    id: 'q_z3_1',
    title: 'Deep Vault Raider',
    description: 'Grab a relic from Deep Vault (Zone 3).',
    kind: 'pickup_z3',
    target: 1,
    rewardCash: 2200,
  },
  {
    id: 'q_escape_1',
    title: 'Clean Getaway',
    description: 'Escape a Warden chase back to Home Plaza.',
    kind: 'escape_warden',
    target: 1,
    rewardCash: 1800,
  },
  {
    id: 'q_epic_1',
    title: 'Purple Vault',
    description: 'Place an Epic or higher relic.',
    kind: 'place_epic',
    target: 1,
    rewardCash: 4000,
  },
  {
    id: 'q_fuse_1',
    title: 'Golden Squad',
    description: 'Fuse 3 identical pets into a Golden pet.',
    kind: 'fuse_pet',
    target: 1,
    rewardCash: 6000,
  },
  {
    id: 'q_rebirth_1',
    title: 'Master Reset',
    description: 'Complete a Rebirth at the Rebirth Portal.',
    kind: 'rebirth',
    target: 1,
    rewardCash: 15000,
  },
];

export const QUEST_BY_ID: Record<string, QuestConfig> = Object.fromEntries(
  QUEST_CATALOG.map((q) => [q.id, q])
);
