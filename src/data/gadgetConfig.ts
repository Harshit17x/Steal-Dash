export type GadgetId = 'dash' | 'decoy' | 'grapple' | 'cloak';

export interface GadgetConfig {
  id: GadgetId;
  name: string;
  cost: number;
  cooldown: number;
  duration: number;
  badgeColor: string;
  description: string;
}

export const GADGETS: readonly GadgetConfig[] = [
  {
    id: 'dash',
    name: 'Sonic Dash',
    cost: 800,
    cooldown: 4.0,
    duration: 0.28,
    badgeColor: '#06b6d4',
    description: 'Burst forward for 0.28 seconds in the direction you face.',
  },
  {
    id: 'decoy',
    name: 'Holo-Decoy',
    cost: 4500,
    cooldown: 14.0,
    duration: 5.0,
    badgeColor: '#a855f7',
    description: 'Drops a glowing hologram that distracts the Giant Warden.',
  },
  {
    id: 'grapple',
    name: 'Vault Grapple',
    cost: 12000,
    cooldown: 8.0,
    duration: 0.45,
    badgeColor: '#84cc16',
    description: 'Latch onto overhead grapple anchors to clear hazard lanes.',
  },
  {
    id: 'cloak',
    name: 'Ghost Cloak',
    cost: 32000,
    cooldown: 18.0,
    duration: 4.5,
    badgeColor: '#38bdf8',
    description: 'Turns you invisible, resetting Warden chase and spotlights.',
  },
];

export const GADGET_BY_ID: Record<GadgetId, GadgetConfig> = Object.fromEntries(
  GADGETS.map((g) => [g.id, g])
) as Record<GadgetId, GadgetConfig>;
