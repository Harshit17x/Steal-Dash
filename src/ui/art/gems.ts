import { RARITY_COLORS, type Rarity } from '../../data/lootConfig';
import { INK, ol, sparkle, type ArtDef } from './ink';

/** Mix a #rrggbb colour toward white (t>0) or black (t<0). */
export function shadeHex(hex: string, t: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  const target = t > 0 ? 255 : 0;
  const k = Math.abs(t);
  const ch = (v: number) => Math.round(v + (target - v) * k);
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

interface GemShape {
  /** Outline silhouette. */
  outer: string;
  /** Light facet (top-left). */
  light: string;
  /** Dark facet (bottom-right). */
  dark: string;
  /** Thin facet lines. */
  lines: string;
  extra?: string;
}

const GEM_SHAPES: Record<Rarity, GemShape> = {
  common: {
    outer: 'M12 3.2l7.4 4.3v9L12 20.8l-7.4-4.3v-9z',
    light: 'M12 3.2 4.6 7.5v9l3-1.8V9.3L12 6.7z',
    dark: 'M12 20.8l7.4-4.3v-9l-3 1.8v5.4L12 17.3z',
    lines: 'M7.6 9.3 12 6.7l4.4 2.6v5.4L12 17.3l-4.4-2.6z',
  },
  uncommon: {
    outer: 'M8.2 3h7.6l4.6 4.6v8.8L15.8 21H8.2l-4.6-4.6V7.6z',
    light: 'M8.2 3 3.6 7.6v8.8l3.6-1.4V9l2-2h5.6l.8-4z',
    dark: 'M15.8 21l4.6-4.6V7.6L16.8 9v6l-2 2H9.2l-1 4z',
    lines: 'M9.2 7h5.6l2 2v6l-2 2H9.2l-2-2V9z',
  },
  rare: {
    outer: 'M6.5 3.5h11l4 5.6L12 21.2 2.5 9.1z',
    light: 'M6.5 3.5h4.3L8.9 9.1H2.5z',
    dark: 'M12 21.2l3.1-12.1h6.4z',
    lines: 'M2.5 9.1h19M10.8 3.5 8.9 9.1 12 21.2l3.1-12.1-1.9-5.6',
  },
  epic: {
    outer: 'M12 1.8l5.8 5v10.4L12 22.2l-5.8-5V6.8z',
    light: 'M12 1.8 6.2 6.8v10.4L12 22.2z',
    dark: 'M12 1.8l5.8 5v10.4L12 22.2l2.4-5.2V7z',
    lines: 'M12 1.8v20.4M6.2 6.8 12 9.4l5.8-2.6',
  },
  legendary: {
    outer: 'M12 2.4L14.7 7.6L20.6 7.4L17.4 12.4L20.6 17.4L14.7 17.2L12 22.4L9.3 17.2L3.4 17.4L6.6 12.4L3.4 7.4L9.3 7.6Z',
    light: 'M12 2.4 9.3 7.6 3.4 7.4l3.2 5 5.4-.1z',
    dark: 'M12 22.4l2.7-5.2 5.9.2-3.2-5-5.4.1z',
    lines: 'M12 2.4v20M6.6 12.4h10.8M9.3 7.6l5.4 9.6M14.7 7.6l-5.4 9.6',
    extra: sparkle(19.6, 3.8, 2.6, '#fff', 1),
  },
  mythic: {
    outer: 'M12 21s-8.6-5.4-8.6-11.2C3.4 6.4 5.8 4 8.6 4c1.5 0 2.7.7 3.4 1.8C12.7 4.7 13.9 4 15.4 4c2.8 0 5.2 2.4 5.2 5.8C20.6 15.6 12 21 12 21z',
    light: 'M12 5.8C11.3 4.7 10.1 4 8.6 4 5.8 4 3.4 6.4 3.4 9.8c0 .6.1 1.2.2 1.8L12 10z',
    dark: 'M12 21s8.6-5.4 8.6-11.2c0-.4 0-.8-.1-1.2L12 14.4z',
    lines: 'M3.6 11.6 12 10l8.5-1.4M12 10v4.4M12 5.8V10',
    extra: sparkle(20.4, 3.4, 2.6, '#fff', 1) + sparkle(3.6, 18.6, 1.8, '#fff', 0.9),
  },
};

function gem(rarity: Rarity): ArtDef {
  const base = RARITY_COLORS[rarity];
  const s = GEM_SHAPES[rarity];
  return {
    viewBox: '0 0 24 24',
    body:
      `<path d="${s.outer}" fill="${base}"/>` +
      `<path d="${s.light}" fill="${shadeHex(base, 0.55)}"/>` +
      `<path d="${s.dark}" fill="${shadeHex(base, -0.28)}"/>` +
      `<path d="${s.lines}" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round" stroke-opacity=".55"/>` +
      `<path d="${s.outer}" fill="none" ${ol()}/>` +
      (s.extra ?? ''),
  };
}

export const RARITY_ORDER: readonly Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];

export const GEMS = {
  'gem-common': gem('common'),
  'gem-uncommon': gem('uncommon'),
  'gem-rare': gem('rare'),
  'gem-epic': gem('epic'),
  'gem-legendary': gem('legendary'),
  'gem-mythic': gem('mythic'),
} satisfies Record<`gem-${Rarity}`, ArtDef>;

/* ------------------------------------------------------------------ */
/* Zone badges: shields in each zone's accent colour with a numeral.  */
/* ------------------------------------------------------------------ */

const SHIELD = 'M12 1.8l8.6 3v6.4c0 5-3.6 9.1-8.6 11C7 20.3 3.4 16.2 3.4 11.2V4.8z';
const NUMERALS: Record<1 | 2 | 3, string> = {
  1: 'M10 8.6 12.6 7v8.8',
  2: 'M9.4 9.2c.3-1.3 1.3-2.1 2.7-2.1 1.5 0 2.5.9 2.5 2.1 0 2.4-5.2 3.8-5.2 6.6h5.4',
  3: 'M9.4 8.4c.5-.9 1.5-1.3 2.6-1.3 1.5 0 2.5.8 2.5 2 0 1.1-1 1.9-2.4 1.9 1.6 0 2.7.9 2.7 2.2 0 1.4-1.2 2.4-2.8 2.4-1.2 0-2.2-.5-2.8-1.5',
};

function zoneBadge(n: 1 | 2 | 3, color: string): ArtDef {
  return {
    viewBox: '0 0 24 24',
    body:
      `<path d="${SHIELD}" fill="${color}" ${ol()}/>` +
      `<path d="M12 4.2v15.4c3.6-1.6 6.2-4.8 6.2-8.6V6.4z" fill="${shadeHex(color, -0.22)}"/>` +
      `<path d="M6 6.6v4.2" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-opacity=".7"/>` +
      `<path d="${SHIELD}" fill="none" ${ol()}/>` +
      `<path d="${NUMERALS[n]}" fill="none" stroke="${INK}" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<path d="${NUMERALS[n]}" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  };
}

/** Zone accent colours mirror `--zone-z*-accent` in tokens.css. */
export const ZONE_COLORS = { 1: '#2fd6ff', 2: '#ff3d9a', 3: '#ffc531' } as const;

export const ZONE_BADGES = {
  'zone-1': zoneBadge(1, ZONE_COLORS[1]),
  'zone-2': zoneBadge(2, ZONE_COLORS[2]),
  'zone-3': zoneBadge(3, ZONE_COLORS[3]),
} satisfies Record<string, ArtDef>;
