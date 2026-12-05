import { INK, type ArtDef } from './ink';

/**
 * Decorative pieces.
 *  - `deco-ribbon` is a stretchable sprite symbol (tinted with currentColor) used behind
 *    card titles; its outline uses non-scaling strokes so it stays crisp when stretched.
 *  - The rest are tiny standalone SVGs exposed to CSS as `--sd-art-*` custom properties
 *    (data URIs), so stylesheets can layer them as backgrounds without extra requests.
 */
const NS = `vector-effect="non-scaling-stroke" stroke="${INK}" stroke-width="3" stroke-linejoin="round"`;

export const DECOR_SYMBOLS = {
  'deco-ribbon': {
    viewBox: '0 0 100 24',
    par: 'none',
    body: `
      <path d="M0 7h12v15H0l4-7.5z" fill="currentColor" ${NS}/>
      <path d="M100 7H88v15h12l-4-7.5z" fill="currentColor" ${NS}/>
      <path d="M0 7h12v15H0l4-7.5zM100 7H88v15h12l-4-7.5z" fill="${INK}" fill-opacity=".28"/>
      <path d="M8 18l4 4v-4zM92 18l-4 4v-4z" fill="${INK}" fill-opacity=".55"/>
      <path d="M8 2h84v16H8z" fill="currentColor" ${NS}/>
      <path d="M8 13h84v5H8z" fill="${INK}" fill-opacity=".14"/>
      <path d="M10 4.6h80" stroke="#fff" stroke-opacity=".45" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linecap="round"/>
    `,
  },
} satisfies Record<string, ArtDef>;

const svgUri = (markup: string): string =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" ${markup}</svg>`
  )}")`;

/** CSS custom-property values (already wrapped in url("…")). */
export const DECOR_CSS_VARS: Record<string, string> = {
  /** Top gloss for chunky buttons; stretch with background-size. */
  '--sd-art-gloss': svgUri(
    `viewBox="0 0 100 40" preserveAspectRatio="none"><path d="M5 3h90a3 3 0 0 1 3 3v8C72 21 30 21 2 13V6a3 3 0 0 1 3-3z" fill="#fff" fill-opacity=".3"/>`
  ),
  /** Diagonal candy stripes for panel headers (tile 24×24). */
  '--sd-art-stripes': svgUri(
    `width="24" height="24" viewBox="0 0 24 24"><path d="M-6 18 18-6M6 30 30 6" stroke="#fff" stroke-opacity=".12" stroke-width="6"/>`
  ),
  /** Panel corner rivet (tile 14×14). */
  '--sd-art-rivet': svgUri(
    `width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="4" fill="#fff" fill-opacity=".9" stroke="${INK}" stroke-width="2"/><circle cx="5.8" cy="5.8" r="1.2" fill="#fff"/>`
  ),
  /** Soft sparkle used on title / celebration surfaces (tile 40×40). */
  '--sd-art-sparkle': svgUri(
    `width="40" height="40" viewBox="0 0 40 40"><path d="M10 4q1 5 6 6-5 1-6 6-1-5-6-6 5-1 6-6zM30 22q.7 3.3 4 4-3.3.7-4 4-.7-3.3-4-4 3.3-.7 4-4z" fill="#fff" fill-opacity=".55"/>`
  ),
};
