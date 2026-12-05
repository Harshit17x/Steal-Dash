export const BASE_DISPLAY_SPEED = 50;
export const SPEED_DISPLAY_STEP = 5;
export const SPEED_REAL_BONUS_PER_LEVEL = 0.04;
export const MAX_SPEED_LEVEL = 25;

/** Displayed Shoe-Shop speed number (Lv 0 -> 50, Lv 1 -> 55, Lv 2 -> 60...). */
export function getDisplayedSpeed(level: number): number {
  const clamped = Math.max(0, Math.min(MAX_SPEED_LEVEL, Math.floor(level)));
  return BASE_DISPLAY_SPEED + clamped * SPEED_DISPLAY_STEP;
}

/** V4 D4: the curve flattens after this level (+4 %/lv before, +1.5 %/lv after; tuned by the D4 raid-time gate). */
export const SPEED_SOFTCAP_LEVEL = 10;
export const SPEED_LATE_BONUS_PER_LEVEL = 0.015;

/**
 * Real movement multiplier applied in PlayerController.
 * V4 D4 diminishing curve: +4 %/lv to Lv 10, then +1.5 %/lv → ×1.625 at Lv 25
 * (was a flat +4 % → ×2.0, which trivialised guards and gaps).
 */
export function getRealSpeedMultiplier(level: number): number {
  const clamped = Math.max(0, Math.min(MAX_SPEED_LEVEL, Math.floor(level)));
  const early = Math.min(clamped, SPEED_SOFTCAP_LEVEL);
  const late = Math.max(0, clamped - SPEED_SOFTCAP_LEVEL);
  return 1 + early * SPEED_REAL_BONUS_PER_LEVEL + late * SPEED_LATE_BONUS_PER_LEVEL;
}

/** V4 D4 late speed sink: past Lv 25 the Shoe Shop sells Dash charges (capacity 1 → 3). */
export const MAX_DASH_CHARGES = 3;
export const DASH_RECHARGE_SEC = 15;
export function getDashChargeCost(owned: number): number {
  if (owned >= MAX_DASH_CHARGES) return 0;
  return [2_500_000, 12_000_000, 60_000_000][owned]!;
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
