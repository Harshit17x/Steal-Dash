/**
 * V4 D4 "Heat" tiers: every rebirth adds a security mutator, so the game
 * changes instead of only getting easier (the rebirth income multiplier is the
 * matching reward). R5+ rotates 3 of the 4 mutators daily.
 */
export type HeatMutator = 'motion_sensors' | 'drone_patrol' | 'timed_doors' | 'decoy_cages';

export const HEAT_LADDER: readonly HeatMutator[] = ['motion_sensors', 'drone_patrol', 'timed_doors', 'decoy_cages'];

export const HEAT_INFO: Record<HeatMutator, { label: string; text: string }> = {
  motion_sensors: { label: 'Motion Sensors', text: 'Vault cameras see 25% farther.' },
  drone_patrol: { label: 'Drone Patrol', text: 'Street guards are 15% more alert.' },
  timed_doors: { label: 'Timed Doors', text: 'Vault doors cycle: open 20 s, shut 10 s.' },
  decoy_cages: { label: 'Decoy Cages', text: 'Some cages are rigged: cracking one triggers lockdown.' },
};

export const MOTION_SENSOR_RANGE_MULT = 1.25;
export const DRONE_PATROL_ALERTNESS = 1.15;
export const TIMED_DOOR = { openSec: 20, closedSec: 10 } as const;
export const DECOY_CAGE_CHANCE = 0.35;

/** Heat tier shown in UI: 0..5 (5 = rotating). */
export function heatTier(rebirths: number): number {
  return Math.max(0, Math.min(5, Math.floor(rebirths)));
}

/** Mutators active at this rebirth count. `day` = days since epoch (rotation key for R5+). */
export function activeMutators(rebirths: number, day = Math.floor(Date.now() / 86_400_000)): HeatMutator[] {
  const r = Math.max(0, Math.floor(rebirths));
  if (r < 5) return HEAT_LADDER.slice(0, r);
  const off = ((day % HEAT_LADDER.length) + HEAT_LADDER.length) % HEAT_LADDER.length;
  return HEAT_LADDER.filter((_, i) => i !== off); // 3 of 4, a different one rests each day
}
