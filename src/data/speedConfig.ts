export const BASE_DISPLAY_SPEED = 50;
export const SPEED_DISPLAY_STEP = 5;
export const SPEED_REAL_BONUS_PER_LEVEL = 0.04;
export const MAX_SPEED_LEVEL = 25;

/** Displayed Shoe-Shop speed number (Lv 0 -> 50, Lv 1 -> 55, Lv 2 -> 60...). */
export function getDisplayedSpeed(level: number): number {
  const clamped = Math.max(0, Math.min(MAX_SPEED_LEVEL, Math.floor(level)));
  return BASE_DISPLAY_SPEED + clamped * SPEED_DISPLAY_STEP;
}

/** Real movement multiplier applied in PlayerController (+4% per level). */
export function getRealSpeedMultiplier(level: number): number {
  const clamped = Math.max(0, Math.min(MAX_SPEED_LEVEL, Math.floor(level)));
  return 1 + clamped * SPEED_REAL_BONUS_PER_LEVEL;
}

/**
 * Shoe Shop cost: $1,800 × 1.32^level (V3 balance pass). Gentle growth keeps a
 * purchase within reach every few minutes through the Zone-2 plateau.
 */
export function getSpeedUpgradeCost(currentLevel: number): number {
  const lv = Math.max(0, Math.floor(currentLevel));
  if (lv >= MAX_SPEED_LEVEL) return 0;
  return Math.round((1800 * Math.pow(1.32, lv)) / 10) * 10;
}
