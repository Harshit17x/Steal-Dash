/**
 * Zone access gates (V3 balance pass, 45–60 min to first rebirth).
 *
 * Players can always walk into a zone, but relics there can only be stolen once
 * the zone is unlocked. Shared by the game (interaction canUse, guide target,
 * prompt) and the economy simulator, so balance tests match what ships.
 */
export type ZoneNumber = 1 | 2 | 3;

export interface ZoneAccessState {
  unlockedPads: readonly string[];
  rebirths: number;
  speedLevel: number;
}

export interface ZoneGate {
  /** Any one requirement unlocks the zone. */
  pad?: string;
  minSpeedLevel?: number;
  minRebirths?: number;
  /** Short reason shown on the prompt when locked. */
  lockedLabel: string;
}

export const ZONE_GATES: Record<2 | 3, ZoneGate> = {
  // Displayed speed = 50 + 5 × level, so level 7 shows as "Speed 85".
  2: { pad: 'pad_ped4', minSpeedLevel: 7, lockedLabel: 'Locked · Buy Pedestal #4 or reach Speed 85' },
  3: { minRebirths: 1, lockedLabel: 'Locked · Rebirth once to unlock Zone 3' },
};

export function canEnterZone(zone: ZoneNumber, s: ZoneAccessState): boolean {
  if (zone === 1) return true;
  const g = ZONE_GATES[zone];
  return (
    (g.pad !== undefined && s.unlockedPads.includes(g.pad)) ||
    (g.minSpeedLevel !== undefined && s.speedLevel >= g.minSpeedLevel) ||
    (g.minRebirths !== undefined && s.rebirths >= g.minRebirths)
  );
}

export function zoneLockedLabel(zone: ZoneNumber): string {
  return zone === 1 ? '' : ZONE_GATES[zone].lockedLabel;
}
