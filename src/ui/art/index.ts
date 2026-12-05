import type { Rarity } from '../../data/lootConfig';
import { DECOR_CSS_VARS, DECOR_SYMBOLS } from './decor';
import { GEMS, ZONE_BADGES } from './gems';
import { ICONS_24 } from './icons24';
import { ILLUSTRATIONS } from './illustrations';
import type { ArtDef } from './ink';

/**
 * Steal & Dash original SVG art set. Every entry becomes a `<symbol id="sd-icon-NAME">`
 * in the inline sprite injected by `injectIconSprite()` (src/ui/icons.ts), so it is used
 * exactly like the legacy glyphs: `createIcon('art-cash')`, `iconHtml('ill-pets', 'sd-ill')`.
 */
export const ART_SYMBOLS = {
  ...ICONS_24,
  ...GEMS,
  ...ZONE_BADGES,
  ...ILLUSTRATIONS,
  ...DECOR_SYMBOLS,
} satisfies Record<string, ArtDef>;

export type ArtName = keyof typeof ART_SYMBOLS;

export { DECOR_CSS_VARS };
export type { ArtDef };

export function rarityGem(rarity: Rarity): ArtName {
  return `gem-${rarity}`;
}

/** Zone badge for a zone sign title such as "Zone 2 · Laser Hall". */
export function zoneBadgeFor(text: string): ArtName | null {
  const m = /zone\s*([123])/i.exec(text);
  return m ? (`zone-${m[1]}` as ArtName) : null;
}

/** Best-fit badge icon for an in-world pad / stall label. */
export function worldLabelArt(text: string): ArtName {
  const t = text.toLowerCase();
  if (t.includes('shoe') || t.includes('speed')) return 'art-shoe';
  if (t.includes('aura')) return 'art-aura';
  if (t.includes('market')) return 'art-market';
  if (t.includes('pedestal')) return 'art-pedestal';
  if (t.includes('glove') || t.includes('harness') || t.includes('carry')) return 'art-bag';
  if (t.includes('launch')) return 'art-dash';
  if (t.includes('egg') || t.includes('pet')) return 'art-paw';
  if (t.includes('rebirth')) return 'art-rebirth';
  if (t.includes('plot') || t.includes('deck') || t.includes('floor') || t.includes('perimeter')) return 'art-build';
  return 'art-cash';
}

/** Icon for a floating popup string ("+$250", "+3 Coins", "!", "?"). */
export function popupArt(text: string): ArtName | null {
  const t = text.trim();
  if (t === '!' || t === '!!') return 'art-alert';
  if (t === '?' || t === '??') return 'art-question';
  if (t.includes('$')) return 'art-cash';
  if (/diamond|💎/i.test(t)) return 'art-gem';
  if (/coin/i.test(t)) return 'art-coin';
  if (/speed|spd/i.test(t)) return 'art-shoe';
  return null;
}
