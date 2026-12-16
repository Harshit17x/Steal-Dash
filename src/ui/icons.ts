import { ART_SYMBOLS, DECOR_CSS_VARS, type ArtName } from './art';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SPRITE_ID = 'sd-svg-sprite';

/** Legacy mono glyphs (24-unit, main fill = currentColor). */
type GlyphName =
  | 'coin'
  | 'paw'
  | 'gear'
  | 'star'
  | 'rebirth'
  | 'shop'
  | 'quest'
  | 'settings'
  | 'sound'
  | 'sound-off'
  | 'lock'
  | 'check'
  | 'crown'
  | 'play'
  | 'gift'
  | 'book'
  | 'trophy'
  | 'bolt'
  | 'close'
  | 'hat'
  | 'palette'
  | 'sparkles'
  | 'shoe'
  | 'moon'
  | 'bag'
  | 'map'
  | 'golden-sail'
  | 'sun-key'
  | 'more';

/** Any sprite symbol: legacy glyphs plus the full-colour art set in `src/ui/art/`. */
export type IconName = GlyphName | ArtName;

const SYMBOLS: Record<GlyphName, string> = {
  'golden-sail': `<g stroke="#232543" stroke-width="1.35" stroke-linejoin="round" stroke-linecap="round">
    <path fill="#ffd034" d="M12 2 3 15h9z"/><path fill="#fff5bc" d="M14 7v8h7z"/>
    <path fill="#ff5f53" d="M12 2h6l-1.5 1.5L18 5h-6z"/><path d="M12 2v16"/>
    <path fill="#ff9f1e" d="M1.5 17h21l-4.2 4.6H5.5z"/>
    <path stroke="#fff6ac" d="M6.5 18.8h10"/><path stroke="#0ce3ee" stroke-width="1.9" d="M3 22q2-2 4 0t4 0 4 0 4 0"/>
  </g>`,
  map: `<path fill="#68e1b6" stroke="#effaff" stroke-width="1.8" stroke-linejoin="round" d="M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3Z"/><path stroke="#136391" stroke-width="1.5" d="M9 3v16m6-14v16"/><path stroke="#fff" fill="none" stroke-dasharray="2 1" stroke-width="1.8" d="M4 15Q8 7 14 12T20 8"/>`,
  'sun-key': `<g stroke-linejoin="round" stroke-linecap="round"><path stroke="#ffb332" fill="#ffda43" stroke-width="1.5" d="M10 11 2 19l3 3 2-2 2 1 2-2-2-2 4-4Z"/><circle cx="15" cy="9" r="6.4" stroke="#fff799" stroke-width="2" fill="#ffad21"/><path fill="#fff" d="m15 4 1.5 3.5L20 9l-3.5 1.5L15 14l-1.5-3.5L10 9l3.5-1.5Z"/></g>`,
  coin: `
    <circle cx="12" cy="12" r="9.5" fill="currentColor" stroke="#1d2433" stroke-width="2.2"/>
    <circle cx="12" cy="12" r="6" fill="none" stroke="#1d2433" stroke-width="1.6" opacity="0.45"/>
    <path d="M12 7v10M14.3 9.2c0-1-.9-1.6-2.3-1.6s-2.3.6-2.3 1.5c0 2.1 4.6 1.2 4.6 3.5 0 1-.9 1.7-2.3 1.7s-2.4-.7-2.4-1.7" fill="none" stroke="#1d2433" stroke-width="2" stroke-linecap="round"/>
  `,
  paw: `
    <ellipse cx="12" cy="15.5" rx="5.2" ry="4.2" fill="currentColor" stroke="#1d2433" stroke-width="2"/>
    <circle cx="6.2" cy="10.2" r="2.2" fill="currentColor" stroke="#1d2433" stroke-width="1.8"/>
    <circle cx="10" cy="6.6" r="2.2" fill="currentColor" stroke="#1d2433" stroke-width="1.8"/>
    <circle cx="14.2" cy="6.6" r="2.2" fill="currentColor" stroke="#1d2433" stroke-width="1.8"/>
    <circle cx="17.8" cy="10.2" r="2.2" fill="currentColor" stroke="#1d2433" stroke-width="1.8"/>
  `,
  gear: `
    <path d="M10.4 2.8h3.2l.7 2.2a7 7 0 0 1 1.7.7l2.1-1.1 2.2 2.2-1.1 2.1c.3.5.5 1.1.7 1.7l2.3.7v3.2l-2.3.7a7 7 0 0 1-.7 1.7l1.1 2.1-2.2 2.2-2.1-1.1c-.5.3-1.1.5-1.7.7l-.7 2.3h-3.2l-.7-2.3a7 7 0 0 1-1.7-.7l-2.1 1.1-2.2-2.2 1.1-2.1a7 7 0 0 1-.7-1.7l-2.3-.7v-3.2l2.3-.7c.2-.6.4-1.2.7-1.7L3.7 6.8l2.2-2.2L8 5.7c.5-.3 1.1-.5 1.7-.7l.7-2.2Z" fill="currentColor" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="12" cy="12" r="3.3" fill="#ffffff" stroke="#1d2433" stroke-width="2"/>
  `,
  star: `
    <path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.6Z" fill="currentColor" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>
  `,
  rebirth: `
    <path d="M20 12a8 8 0 1 1-2.3-5.6" fill="none" stroke="#1d2433" stroke-width="5.2" stroke-linecap="round"/>
    <path d="M20 12a8 8 0 1 1-2.3-5.6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M14.5 7.2h5.2V2" fill="none" stroke="#1d2433" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M14.5 7.2h5.2V2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="#1d2433" stroke-width="1.8"/>
  `,
  shop: `
    <path d="M4.5 9h15l1.2 11a1.5 1.5 0 0 1-1.5 1.6H4.8A1.5 1.5 0 0 1 3.3 20L4.5 9Z" fill="currentColor" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>
    <path d="M8.5 9V6.8a3.5 3.5 0 0 1 7 0V9" fill="none" stroke="#1d2433" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="9.2" cy="12.2" r="1" fill="#1d2433"/>
    <circle cx="14.8" cy="12.2" r="1" fill="#1d2433"/>
  `,
  quest: `
    <rect x="5" y="3.5" width="14" height="17.5" rx="3" fill="currentColor" stroke="#1d2433" stroke-width="2"/>
    <rect x="8.5" y="2" width="7" height="3.5" rx="1.4" fill="#ffc531" stroke="#1d2433" stroke-width="1.8"/>
    <path d="M8.5 10l1.6 1.6 3.2-3.2M8.5 15.5h7" fill="none" stroke="#1d2433" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  `,
  settings: `
    <path d="M4 7h16M4 12h16M4 17h16" stroke="#1d2433" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="9" cy="7" r="2.5" fill="currentColor" stroke="#1d2433" stroke-width="2"/>
    <circle cx="15" cy="12" r="2.5" fill="currentColor" stroke="#1d2433" stroke-width="2"/>
    <circle cx="10" cy="17" r="2.5" fill="currentColor" stroke="#1d2433" stroke-width="2"/>
  `,
  sound: `
    <path d="M4 9.5h4l5.2-4.2v13.4L8 14.5H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z" fill="currentColor" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>
    <path d="M16.5 8.8a4.6 4.6 0 0 1 0 6.4M19.2 6.2a8.2 8.2 0 0 1 0 11.6" fill="none" stroke="#1d2433" stroke-width="2.2" stroke-linecap="round"/>
  `,
  'sound-off': `
    <path d="M4 9.5h4l5.2-4.2v13.4L8 14.5H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z" fill="currentColor" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>
    <path d="M16.5 9.5l4.5 5M21 9.5l-4.5 5" fill="none" stroke="#1d2433" stroke-width="2.4" stroke-linecap="round"/>
  `,
  lock: `
    <path d="M7.5 10.5V7.8a4.5 4.5 0 0 1 9 0v2.7" fill="none" stroke="#1d2433" stroke-width="2.5" stroke-linecap="round"/>
    <rect x="5" y="10.5" width="14" height="10.5" rx="3" fill="currentColor" stroke="#1d2433" stroke-width="2"/>
    <circle cx="12" cy="15.5" r="1.6" fill="#1d2433"/>
  `,
  check: `
    <path d="M5 12.5l4.8 4.8L19.5 7.5" fill="none" stroke="#1d2433" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M5 12.5l4.8 4.8L19.5 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  `,
  crown: `
    <path d="M3.2 18.5L2.4 7.5l5.4 4.2L12 5.2l4.2 6.5 5.4-4.2-.8 11H3.2Z" fill="currentColor" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>
    <rect x="3.5" y="18.2" width="17" height="2.6" rx="1.2" fill="currentColor" stroke="#1d2433" stroke-width="1.8"/>
  `,
  play: `
    <path d="M6.5 4.4l13 7.6-13 7.6V4.4Z" fill="currentColor" stroke="#1d2433" stroke-width="2.2" stroke-linejoin="round"/>
  `,
  gift: `
    <rect x="4" y="9.5" width="16" height="11" rx="2.5" fill="currentColor" stroke="#1d2433" stroke-width="2"/>
    <rect x="3" y="6" width="18" height="4" rx="1.5" fill="currentColor" stroke="#1d2433" stroke-width="2"/>
    <path d="M12 6v14.5" stroke="#1d2433" stroke-width="2.2"/>
    <path d="M12 6c-1.5-2.5-4.5-2.2-4.5-.2 0 1.4 2.4 1.6 4.5.2Zm0 0c1.5-2.5 4.5-2.2 4.5-.2 0 1.4-2.4 1.6-4.5.2Z" fill="#ffc531" stroke="#1d2433" stroke-width="1.8" stroke-linejoin="round"/>
  `,
  book: `
    <path d="M3.5 5.5A2.5 2.5 0 0 1 6 3h5.5v16H6a2.5 2.5 0 0 0-2.5 2.5v-16ZM20.5 5.5A2.5 2.5 0 0 0 18 3h-5.5v16H18a2.5 2.5 0 0 1 2.5 2.5v-16Z" fill="currentColor" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>
  `,
  trophy: `
    <path d="M7 4h10v5.5a5 5 0 0 1-10 0V4Z" fill="currentColor" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>
    <path d="M7 5.5H4.2a1.2 1.2 0 0 0-1.2 1.2v1.6a3 3 0 0 0 3 3H7M17 5.5h2.8a1.2 1.2 0 0 1 1.2 1.2v1.6a3 3 0 0 1-3 3H17" fill="none" stroke="#1d2433" stroke-width="2" stroke-linecap="round"/>
    <path d="M12 14.5V18M8.2 20h7.6" stroke="#1d2433" stroke-width="2.4" stroke-linecap="round"/>
  `,
  bolt: `
    <path d="M13.5 2.5L5.5 13h5.6l-1.1 8.5L18.5 11h-5.6l.6-8.5Z" fill="currentColor" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>
  `,
  close: `
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>
  `,
  hat: `
    <path d="M5 14a7 7 0 0 1 14 0v2H5v-2Z" fill="currentColor" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>
    <rect x="3.5" y="15.5" width="17" height="3.5" rx="1.6" fill="currentColor" stroke="#1d2433" stroke-width="2"/>
    <circle cx="12" cy="5.5" r="2" fill="currentColor" stroke="#1d2433" stroke-width="1.8"/>
  `,
  palette: `
    <path d="M12 3a9 9 0 1 0 0 18c1.5 0 2.5-1 2.5-2.2 0-.6-.2-1.1-.5-1.5-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.2A3.3 3.3 0 0 0 21 10.7C21 6.4 17 3 12 3Z" fill="currentColor" stroke="#1d2433" stroke-width="2"/>
    <circle cx="7.8" cy="10.5" r="1.3" fill="#ff3b4e"/>
    <circle cx="11" cy="7.5" r="1.3" fill="#ffc531"/>
    <circle cx="15" cy="8.5" r="1.3" fill="#2f80ff"/>
  `,
  sparkles: `
    <path d="M12 2.5l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2 2-5.5Z" fill="currentColor" stroke="#1d2433" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M19 15l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1 1-2.5Z" fill="currentColor" stroke="#1d2433" stroke-width="1.4" stroke-linejoin="round"/>
  `,
  shoe: `
    <path d="M4.5 14.5l3-6.5 3.8 2.2 2.7-1.6 3.5 3.6c1.6.5 2.5 1.4 2.5 2.8v2.5H4.5v-3Z" fill="currentColor" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>
    <path d="M4 17.5h16.5v2.2H4z" fill="#ffffff" stroke="#1d2433" stroke-width="1.8" stroke-linejoin="round"/>
  `,
  moon: `
    <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z" fill="currentColor" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>
  `,
  bag: `
    <path d="M6 8.5h12l1.2 11a1.5 1.5 0 0 1-1.5 1.5H6.3a1.5 1.5 0 0 1-1.5-1.5L6 8.5Z" fill="currentColor" stroke="#1d2433" stroke-width="2" stroke-linejoin="round"/>
    <path d="M9 8.5V6.5a3 3 0 0 1 6 0v2" fill="none" stroke="#1d2433" stroke-width="2.2" stroke-linecap="round"/>
  `,
  more: `
    <circle cx="6" cy="12" r="2.2" fill="currentColor" stroke="#1d2433" stroke-width="1.8"/>
    <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="#1d2433" stroke-width="1.8"/>
    <circle cx="18" cy="12" r="2.2" fill="currentColor" stroke="#1d2433" stroke-width="1.8"/>
  `,
};

export function injectIconSprite(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(SPRITE_ID)) return;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.id = SPRITE_ID;
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.style.width = '0';
  svg.style.height = '0';
  svg.style.overflow = 'hidden';

  const defs = document.createElementNS(SVG_NS, 'defs');
  const glyphMarkup = Object.entries(SYMBOLS)
    .map(([name, body]) => `<symbol id="sd-icon-${name}" viewBox="0 0 24 24">${body}</symbol>`)
    .join('');
  const artMarkup = Object.entries(ART_SYMBOLS)
    .map(([name, art]) => {
      const par = 'par' in art && art.par ? ` preserveAspectRatio="${art.par}"` : '';
      return `<symbol id="sd-icon-${name}" viewBox="${art.viewBox}"${par}>${art.body}</symbol>`;
    })
    .join('');
  defs.innerHTML = glyphMarkup + artMarkup;
  svg.appendChild(defs);
  document.body.prepend(svg);

  // Decorative data-URI art for stylesheets (button gloss, header stripes, rivets…).
  const rootStyle = document.documentElement.style;
  for (const [prop, value] of Object.entries(DECOR_CSS_VARS)) {
    rootStyle.setProperty(prop, value);
  }
}

export function createIcon(name: IconName, className = ''): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className ? `sd-icon ${className}` : 'sd-icon');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#sd-icon-${name}`);
  svg.appendChild(use);
  return svg;
}

export function iconHtml(name: IconName, className = ''): string {
  const cls = className ? `sd-icon ${className}` : 'sd-icon';
  return `<svg class="${cls}" aria-hidden="true"><use href="#sd-icon-${name}"></use></svg>`;
}
