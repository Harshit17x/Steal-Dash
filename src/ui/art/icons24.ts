import { dollar, duo, hi, INK, ol, sparkle, type ArtDef } from './ink';

/**
 * Full-colour 24-unit icons (currencies, stats, status glyphs, controls).
 * Unlike the legacy mono glyphs in `icons.ts`, these carry their own palette so they
 * read on any background; a few category glyphs use `currentColor` for the main fill
 * so a shop item can tint them with its own colour.
 */
const V = '0 0 24 24';
const def = (body: string): ArtDef => ({ viewBox: V, body });

const GOLD = '#ffc531';
const GOLD_DK = '#d99a00';
const GOLD_LT = '#ffe27a';
const GREEN = '#3ddc5f';
const GREEN_DK = '#1fa83f';
const BLUE = '#2fa4ff';
const BLUE_DK = '#1b5fd1';
const PURPLE = '#b05bff';
const RED = '#ff3b4e';

/** Feathered wing (heel of the winged sneaker); reused by the Shoe Shop illustration. */
export const WING =
  'M9.8 9.6C8.8 6.4 7.2 4 4.8 2.6c.2 1.4 0 2.4-.6 3.2-1-.4-2-.4-3 0 .6 1 1.6 1.6 2.6 1.8-.8.8-1.6 1.2-2.4 1.4 1.4 1.6 3.4 2.6 6.2 2.8z';

export const ICONS_24 = {
  /** Cash: green banknote tucked behind a gold $ coin. */
  'art-cash': def(`
    <g transform="rotate(-14 10 10)">
      <rect x="1.5" y="5" width="16.5" height="10" rx="2" fill="${GREEN}" ${ol()}/>
      <rect x="4" y="7.4" width="11.5" height="5.2" rx="1.4" fill="none" stroke="${GREEN_DK}" stroke-width="1.3"/>
      <circle cx="9.75" cy="10" r="1.7" fill="${GREEN_DK}"/>
    </g>
    <circle cx="15.8" cy="15.6" r="6.2" fill="${GOLD}" ${ol()}/>
    <path d="M10.6 17.4a5.2 5.2 0 0 0 9.8 1.4" fill="none" stroke="${GOLD_DK}" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M12 13.4a4.6 4.6 0 0 1 3-2.6" ${hi(1.4)}/>
    ${dollar(15.8, 15.6, 1, 1.6)}
  `),

  /** Coins (soft currency): gold coin with embossed star. */
  'art-coin': def(`
    <circle cx="12" cy="12" r="9.6" fill="${GOLD}" ${ol()}/>
    <path d="M3.6 14a8.6 8.6 0 0 0 16.8 0" fill="none" stroke="${GOLD_DK}" stroke-width="1.8" stroke-linecap="round"/>
    <circle cx="12" cy="11.6" r="5.8" fill="${GOLD_LT}" stroke="${GOLD_DK}" stroke-width="1.4"/>
    <path d="M12 8.1l1.1 2.2 2.4.3-1.8 1.7.5 2.4-2.2-1.2-2.2 1.2.5-2.4-1.8-1.7 2.4-.3z" fill="${GOLD_DK}"/>
    <path d="M5.4 9.2a7.4 7.4 0 0 1 3.6-3.8" ${hi(1.6)}/>
  `),

  'art-ruby': def(`
    <path d="M8 2H16L22 8V16L16 22H8L2 16V8Z" fill="#ff486e" ${ol()}/>
    <path d="M2.9 9 8.4 2.8H16L14 7H9L7 10Z" fill="#ffb6b0"/>
    <path d="M8 21 10 17H14L17 14 21 8V15.5L15.7 21Z" fill="#aa164e"/>
    <path d="M9 7H15L17 10V14L14 17H10L7 14V10Z" fill="#fd2455" ${ol(1.2)}/>
    <path d="m5 6 3-2" ${hi(1.5)}/>
  `),

  /** Diamonds (premium currency). */
  'art-gem': def(`
    <path d="M6.5 3.5h11l4 5.6L12 21.2 2.5 9.1z" fill="#4fd8ff"/>
    <path d="M6.5 3.5h4.3L8.9 9.1H2.5z" fill="#c9f4ff"/>
    <path d="M12 21.2l3.1-12.1h6.4z" fill="#1aa3d9"/>
    <path d="M2.5 9.1h19M10.8 3.5 8.9 9.1 12 21.2l3.1-12.1-1.9-5.6" fill="none" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M6.5 3.5h11l4 5.6L12 21.2 2.5 9.1z" fill="none" ${ol()}/>
  `),

  /** Speed: winged sneaker. */
  'art-shoe': def(`
    <path d="${WING}" fill="#fff" ${ol(1.7)}/>
    <path d="M5.4 6.2c.9.9 2 1.4 3.2 1.6M4.4 9.2c1.2.5 2.4.7 3.8.6" fill="none" stroke="#b9c6d8" stroke-width="1.1" stroke-linecap="round"/>
    <path d="M5 18.4v-7.6c0-1.1.9-1.8 1.9-1.4l2.8 1c.7.3 1.4 0 1.8-.5l1-1.3c.5-.6 1.3-.7 1.9-.3L18.2 11c2.5 1.1 3.9 2.6 3.9 4.7v2.7z" fill="${BLUE}" ${ol()}/>
    <path d="M7 12.2l3.2 1.1" ${hi(1.6, 0.85)}/>
    <path d="M12.6 12.3l1.5 1M14.5 11.1l1.5 1" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M17.2 14.6c1.8.2 3.4 1 4.6 2.2" fill="none" stroke="${BLUE_DK}" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M3.8 18h18.4v1.6c0 .9-.7 1.6-1.6 1.6H5.4c-.9 0-1.6-.7-1.6-1.6z" fill="#fff" ${ol()}/>
    <path d="M6 19.6h14" stroke="${RED}" stroke-width="1.3" stroke-linecap="round"/>
  `),

  /** Carry capacity: orange backpack. */
  'art-bag': def(`
    <path d="M8.6 6.6V5.2a3.4 3.4 0 0 1 6.8 0v1.4" fill="none" ${ol(2.2)}/>
    <rect x="4.4" y="6" width="15.2" height="15.6" rx="4.6" fill="#ff8a3d" ${ol()}/>
    <path d="M5.6 17.6c0 1.6 1.2 2.8 2.8 2.8h7.2c1.6 0 2.8-1.2 2.8-2.8" fill="none" stroke="#e0601a" stroke-width="1.6" stroke-linecap="round"/>
    <rect x="7.6" y="12.6" width="8.8" height="6" rx="2" fill="#ffb27a" ${ol(1.6)}/>
    <path d="M7.6 15h8.8" stroke="${INK}" stroke-width="1.3"/>
    <circle cx="12" cy="15" r="1" fill="${GOLD}" stroke="${INK}" stroke-width="1"/>
    <path d="M7.2 9.4c1.4-.9 3-1.4 4.8-1.4" ${hi(1.6)}/>
  `),

  /** Rebirth: purple circular arrows around a gold star. */
  'art-rebirth': def(`
    ${duo('M19.4 10.6A7.6 7.6 0 0 0 6.4 6.8', PURPLE, 2.6, 1.8)}
    ${duo('M4.6 13.4a7.6 7.6 0 0 0 13 3.8', PURPLE, 2.6, 1.8)}
    <path d="M4 9.4 9.4 8.6 4.6 4z" fill="${PURPLE}" ${ol(1.6)}/>
    <path d="M20 14.6 14.6 15.4 19.4 20z" fill="${PURPLE}" ${ol(1.6)}/>
    <path d="M12 8.2l1.1 2.3 2.5.3-1.9 1.7.5 2.5-2.2-1.2-2.2 1.2.5-2.5-1.9-1.7 2.5-.3z" fill="${GOLD}" ${ol(1.3)}/>
  `),

  /** Cash per second: coin with a green rising arrow. */
  'art-cps': def(`
    <circle cx="9.4" cy="14.2" r="6.8" fill="${GOLD}" ${ol()}/>
    <path d="M3.8 15.6a5.8 5.8 0 0 0 11.2 0" fill="none" stroke="${GOLD_DK}" stroke-width="1.5" stroke-linecap="round"/>
    ${dollar(9.4, 14.2, 1.05, 1.6)}
    <path d="M17.6 2.4l4.6 5.2h-2.7v5.8h-3.8V7.6h-2.7z" fill="${GREEN}" ${ol(1.7)}/>
  `),

  /** Locked: gold padlock with silver shackle. */
  'art-lock': def(`
    ${duo('M7.6 10.6V8.2a4.4 4.4 0 0 1 8.8 0v2.4', '#cbd5e1', 2.2, 1.8)}
    <rect x="4.4" y="10" width="15.2" height="11.6" rx="3" fill="${GOLD}" ${ol()}/>
    <path d="M5.6 18.6c.4 1 1.3 1.6 2.4 1.6h8c1.1 0 2-.6 2.4-1.6" fill="none" stroke="${GOLD_DK}" stroke-width="1.5" stroke-linecap="round"/>
    <circle cx="12" cy="14.6" r="1.8" fill="${INK}"/>
    <path d="M12 15v2.6" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
    <path d="M7 12.4h2.8" ${hi(1.5)}/>
  `),

  /** Day. */
  'art-sun': def(`
    <path d="M12 1.6v3M12 19.4v3M1.6 12h3M19.4 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
    <path d="M12 1.6v3M12 19.4v3M1.6 12h3M19.4 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" stroke="#ffd34d" stroke-width="1.6" stroke-linecap="round"/>
    <circle cx="12" cy="12" r="5.6" fill="${GOLD}" ${ol()}/>
    <path d="M8.8 11a3.4 3.4 0 0 1 2.2-2.4" ${hi(1.5, 0.9)}/>
  `),

  /** Night. */
  'art-moon': def(`
    <path d="M14.6 2.6A9.2 9.2 0 1 0 21.4 16 7.4 7.4 0 0 1 14.6 2.6z" fill="#ffe066" ${ol()}/>
    <path d="M4.6 15.4a8 8 0 0 0 13.6 3.4" fill="none" stroke="#e0b400" stroke-width="1.6" stroke-linecap="round"/>
    <circle cx="8.4" cy="11" r="1.5" fill="#f0c419"/>
    <circle cx="11.2" cy="16" r="1" fill="#f0c419"/>
    ${sparkle(19, 6.4, 2.6, '#fff', 1)}
  `),

  /** Guard alert "!" burst. */
  'art-alert': def(`
    <path d="M12 1L14.5 4.4L18.5 3.1L18.5 7.3L22.5 8.6L20 12L22.5 15.4L18.5 16.7L18.5 20.9L14.5 19.6L12 23L9.5 19.6L5.5 20.9L5.5 16.7L1.5 15.4L4 12L1.5 8.6L5.5 7.3L5.5 3.1L9.5 4.4Z" fill="${RED}" ${ol(1.8)}/>
    <path d="M12 6.6v7" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>
    <path d="M12 6.6v7" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="12" cy="17.4" r="2.2" fill="#fff" ${ol(1.4)}/>
  `),

  /** Guard suspicious "?" bubble. */
  'art-question': def(`
    <path d="M12 2.4c5.2 0 9.2 3.6 9.2 8.2s-4 8.2-9.2 8.2c-.9 0-1.8-.1-2.6-.3L4.8 21l1-4.1C3.9 15.4 2.8 13.1 2.8 10.6 2.8 6 6.8 2.4 12 2.4z" fill="#ffd34d" ${ol()}/>
    <path d="M9.3 8.4c.3-1.4 1.3-2.2 2.8-2.2 1.6 0 2.7 1 2.7 2.3 0 2-2.7 2.1-2.7 4" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="12.1" cy="15.4" r="1.5" fill="${INK}"/>
  `),

  /** Hold-F key cap. */
  'art-key-f': def(`
    <rect x="2.6" y="3" width="18.8" height="18.6" rx="4.2" fill="#9aa3b5" ${ol()}/>
    <rect x="2.6" y="3" width="18.8" height="15" rx="4.2" fill="#fff" ${ol()}/>
    <path d="M9.6 14.6V6.8h5M9.6 10.6h4" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  `),

  /** Close button face. */
  'art-close': def(`
    <rect x="2.4" y="2.4" width="19.2" height="19.2" rx="5.6" fill="${RED}" ${ol()}/>
    <path d="M5.4 7.4c.2-1.2 1-2 2.2-2h8.4" ${hi(1.5, 0.55)}/>
    <path d="M8.3 8.3l7.4 7.4M15.7 8.3l-7.4 7.4" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>
    <path d="M8.3 8.3l7.4 7.4M15.7 8.3l-7.4 7.4" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>
  `),

  /** Done / owned. */
  'art-check': def(`
    <circle cx="12" cy="12" r="9.6" fill="${GREEN}" ${ol()}/>
    <path d="M4.2 14.4a8.4 8.4 0 0 0 15.6 0" fill="none" stroke="${GREEN_DK}" stroke-width="1.6" stroke-linecap="round"/>
    ${duo('M7.4 12.4l3 3 6.2-6.6', '#fff', 2.4, 1.3)}
  `),

  /** Gold star. */
  'art-star': def(`
    <path d="M12 2.6L14.7 8.9L21.5 9.5L16.4 14L17.9 20.7L12 17.2L6.1 20.7L7.6 14L2.5 9.5L9.3 8.9Z" fill="${GOLD}" ${ol()}/>
    <path d="M12 17.2l5.9 3.5-1.5-6.7" fill="none" stroke="${GOLD_DK}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M10 9.6l1.3-2.9" ${hi(1.5, 0.9)}/>
  `),

  /** Settings cog. */
  'art-cog': def(`
    <path d="M10.4 4.2L10.7 1.6L13.3 1.6L13.6 4.2L16.4 5.3L18.4 3.7L20.3 5.6L18.7 7.6L19.8 10.4L22.4 10.7L22.4 13.3L19.8 13.6L18.7 16.4L20.3 18.4L18.4 20.3L16.4 18.7L13.6 19.8L13.3 22.4L10.7 22.4L10.4 19.8L7.6 18.7L5.6 20.3L3.7 18.4L5.3 16.4L4.2 13.6L1.6 13.3L1.6 10.7L4.2 10.4L5.3 7.6L3.7 5.6L5.6 3.7L7.6 5.3Z" fill="#cbd5e1" ${ol(1.8)}/>
    <circle cx="12" cy="12" r="5.4" fill="none" stroke="#94a3b8" stroke-width="1.6"/>
    <circle cx="12" cy="12" r="3" fill="#fff" ${ol(1.8)}/>
    <path d="M6.6 9.4a6 6 0 0 1 2.8-2.8" ${hi(1.5, 0.95)}/>
  `),

  /** Pets: white paw with pink beans. */
  'art-paw': def(`
    <path d="M12 11.2c3.4 0 6 2.8 6 5.6 0 2.2-1.6 3.4-3.4 3.4-1.1 0-1.8-.5-2.6-.5s-1.5.5-2.6.5C7.6 20.2 6 19 6 16.8c0-2.8 2.6-5.6 6-5.6z" fill="#fff" ${ol()}/>
    <ellipse cx="5.2" cy="10" rx="2.2" ry="2.7" transform="rotate(-20 5.2 10)" fill="#fff" ${ol(1.8)}/>
    <ellipse cx="9.4" cy="5.8" rx="2.2" ry="2.8" transform="rotate(-8 9.4 5.8)" fill="#fff" ${ol(1.8)}/>
    <ellipse cx="14.6" cy="5.8" rx="2.2" ry="2.8" transform="rotate(8 14.6 5.8)" fill="#fff" ${ol(1.8)}/>
    <ellipse cx="18.8" cy="10" rx="2.2" ry="2.7" transform="rotate(20 18.8 10)" fill="#fff" ${ol(1.8)}/>
    <ellipse cx="12" cy="16.2" rx="2.6" ry="1.8" fill="#ffb3c7"/>
  `),

  /** VIP crown. */
  'art-crown': def(`
    <path d="M3.4 18L2.4 7.6l5.2 4L12 4.6l4.4 7 5.2-4L20.6 18z" fill="${GOLD}" ${ol()}/>
    <rect x="3.2" y="17.4" width="17.6" height="3.4" rx="1.4" fill="${GOLD_DK}" ${ol(1.8)}/>
    <circle cx="12" cy="13.6" r="1.6" fill="#ff3d9a" stroke="${INK}" stroke-width="1.2"/>
    <path d="M6 13.2l-.4-2.6" ${hi(1.4, 0.9)}/>
  `),

  /** Tycoon pedestal holding a golden relic. */
  'art-pedestal': def(`
    <path d="M7.4 13.6h9.2l-.9 6.4H8.3z" fill="#e8d8b8" ${ol(1.8)}/>
    <rect x="4.4" y="19.2" width="15.2" height="3" rx="1.2" fill="#c9b48a" ${ol(1.8)}/>
    <rect x="5.2" y="11.2" width="13.6" height="3" rx="1.2" fill="#f4efe6" ${ol(1.8)}/>
    <path d="M12 1.8l3.8 4.4L12 10.4 8.2 6.2z" fill="${GOLD}" ${ol(1.8)}/>
    <path d="M12 1.8 8.2 6.2H12z" fill="#fff" opacity=".7"/>
    <path d="M12 10.4l3.8-4.2H12z" fill="${GOLD_DK}" opacity=".7"/>
  `),

  /** Build / expand plot: brick block with a green plus badge. */
  'art-build': def(`
    <rect x="2.4" y="9.6" width="15" height="11.8" rx="1.8" fill="#ff8a5c" ${ol()}/>
    <path d="M2.8 15.4h14.2M7.4 9.8v5.6M12.4 15.4v5.8" stroke="${INK}" stroke-width="1.4"/>
    <path d="M4.4 12.2h1.6" ${hi(1.4)}/>
    <circle cx="17.6" cy="7" r="5.2" fill="${GREEN}" ${ol()}/>
    <path d="M17.6 4.6v4.8M15.2 7h4.8" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
  `),

  /** Black-market price tag with a crescent. */
  'art-market': def(`
    <path d="M2.8 11.6V4.4c0-.9.7-1.6 1.6-1.6h7.2l9.6 9.6-8.8 8.8z" fill="#a35bff" ${ol()}/>
    <circle cx="7.4" cy="7.4" r="1.8" fill="#fff" ${ol(1.4)}/>
    <path d="M14.6 9.6a3.6 3.6 0 1 0 1.8 5.4 2.8 2.8 0 0 1-1.8-5.4z" fill="#ffe066" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M4.6 10.4V5.6" ${hi(1.4, 0.6)}/>
  `),

  /** Aura: glowing halo ring and sparkle. */
  'art-aura': def(`
    <ellipse cx="12" cy="16.4" rx="9" ry="4" fill="none" stroke="${INK}" stroke-width="5"/>
    <ellipse cx="12" cy="16.4" rx="9" ry="4" fill="none" stroke="#d58bff" stroke-width="2.4"/>
    <path d="M5.4 15.2c1.6-.9 4-1.4 6.6-1.4" ${hi(1.2, 0.9)}/>
    ${sparkle(12, 8.2, 6.4, '#fff3a0', 1.6)}
    ${sparkle(19.4, 4.6, 2.4, '#fff', 1.1)}
  `),

  /** Mobile jump: double chevron. */
  'art-jump': def(`
    ${duo('M5.4 12.6 12 6l6.6 6.6', '#fff', 3, 1.8)}
    ${duo('M5.4 19 12 12.4l6.6 6.6', '#fff', 3, 1.8)}
  `),

  /** Mobile use / steal: grabbing glove. */
  'art-hand': def(`
    <path d="M7 11.4V6.2a1.7 1.7 0 0 1 3.4 0v4.2-5.6a1.7 1.7 0 0 1 3.4 0v5.6-4.4a1.7 1.7 0 0 1 3.4 0v5.6-2.2a1.7 1.7 0 0 1 3.4 0v5.4c0 4.2-3 7.2-7.2 7.2h-1c-2.4 0-4-1-5.4-2.8L3.6 14c-.7-.9-.5-2.1.4-2.7.9-.6 2-.4 2.6.4z" fill="#fff" ${ol()}/>
    <path d="M10.4 10.6v2M13.8 10.6v2M17.2 11.4v1.6" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>
  `),

  /** Gadget: winged lightning bolt (Sonic Dash). */
  'art-dash': def(`
    <path d="M14.2 1.8 5.8 13h5.4l-1.6 9.2L18.6 10h-5.6z" fill="${GOLD}" ${ol()}/>
    <path d="M12.6 4.6 8.4 10.6" ${hi(1.4, 0.9)}/>
    <path d="M1.6 9h3M.8 13h2.6M2.2 17h3" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
  `),

  /** Gadget: holo-decoy silhouette. */
  'art-decoy': def(`
    <circle cx="12" cy="6.6" r="3.8" fill="#7ee8ff" ${ol()}/>
    <path d="M4.6 21.4c0-4.6 3.2-8 7.4-8s7.4 3.4 7.4 8z" fill="#7ee8ff" ${ol()}/>
    <path d="M6.4 18.6h11.2M7.6 16h8.8" stroke="#fff" stroke-width="1.2" stroke-dasharray="1.6 1.4"/>
    <path d="M10.2 5.4a2.2 2.2 0 0 1 1.4-1.2" ${hi(1.2, 0.9)}/>
  `),

  /** Gadget: grappling hook. */
  'art-grapple': def(`
    ${duo('M12 2.6v12', '#cbd5e1', 2.4, 1.8)}
    ${duo('M5 11.4c0 5 3 8.6 7 8.6s7-3.6 7-8.6', '#94a3b8', 2.4, 1.8)}
    <path d="M3 13.6 5 10.4l2.4 2.8zM21 13.6 19 10.4l-2.4 2.8z" fill="#94a3b8" ${ol(1.5)}/>
    <circle cx="12" cy="3" r="2.2" fill="${GOLD}" ${ol(1.6)}/>
  `),

  /** Gadget: ghost cloak. */
  'art-ghost': def(`
    <path d="M4.4 21V11a7.6 7.6 0 0 1 15.2 0v10l-2.5-1.8-2.6 1.8-2.5-1.8L9.5 21 7 19.2z" fill="#eef2ff" ${ol()}/>
    <ellipse cx="9.4" cy="10.6" rx="1.3" ry="1.8" fill="${INK}"/>
    <ellipse cx="14.6" cy="10.6" rx="1.3" ry="1.8" fill="${INK}"/>
    <path d="M6.6 8.2a5.6 5.6 0 0 1 3-3.4" ${hi(1.4, 1)}/>
  `),

  /** Cosmetic category: shirt (tinted with currentColor). */
  'art-shirt': def(`
    <path d="M8.6 3.2 3 6 1.8 11.2l3.6 1.2V21h13.2v-8.6l3.6-1.2L21 6l-5.6-2.8c-.6 1.4-1.9 2.2-3.4 2.2s-2.8-.8-3.4-2.2z" fill="currentColor" ${ol()}/>
    <path d="M5.4 12.4V8.8M18.6 12.4V8.8" stroke="${INK}" stroke-width="1.3" stroke-linecap="round" opacity=".5"/>
    <path d="M4.4 7.2l2.8-1.4" ${hi(1.4, 0.8)}/>
  `),

  /** Cosmetic category: pants. */
  'art-pants': def(`
    <path d="M5.4 2.8h13.2l1.6 18.4h-5.6L12 10.4l-2.6 10.8H3.8z" fill="currentColor" ${ol()}/>
    <path d="M5.2 6h13.6" stroke="${INK}" stroke-width="1.4"/>
    <path d="M6.6 9l-.6 6" ${hi(1.4, 0.8)}/>
  `),

  /** Cosmetic category: trail swoosh. */
  'art-trail': def(`
    ${duo('M2.6 18.4c4.4.6 8.6-1.2 11.6-5.6', 'currentColor', 3.2, 1.8)}
    ${sparkle(17.4, 8.2, 5, '#fff3a0', 1.6)}
    ${sparkle(6.6, 9.4, 2.2, '#fff', 1.1)}
  `),

  /** Notification bell (AG-1 top-right log trigger). */
  'art-bell': def(`
    <circle cx="12" cy="4.2" r="1.8" fill="${GOLD}" ${ol(1.6)}/>
    <path d="M6.4 10.6a5.6 5.6 0 0 1 11.2 0c0 3.4 1.8 5 2.4 6.2H4c.6-1.2 2.4-2.8 2.4-6.2z" fill="${GOLD}" ${ol()}/>
    <path d="M5.4 16.8h13.2" stroke="${GOLD_DK}" stroke-width="2" stroke-linecap="round"/>
    <path d="M9.6 18.4a2.4 2.4 0 0 0 4.8 0" fill="${GOLD_DK}" ${ol(1.6)}/>
    <path d="M8.6 9.8a3.8 3.8 0 0 1 2.2-2.6" ${hi(1.4, 0.9)}/>
  `),

  /** Shield icon (AG-2 Defend room tag). */
  'art-shield': def(`
    <path d="M12 2.6 4.4 5.8v5.8c0 4.9 3.3 8.8 7.6 10.2 4.3-1.4 7.6-5.3 7.6-10.2V5.8z" fill="${BLUE}" ${ol()}/>
    <path d="M12 5.4v13.6c2.8-1.2 4.8-4 4.8-7.4V7.4z" fill="${BLUE_DK}" opacity=".45"/>
    <path d="M7.6 8.4 11 7" ${hi(1.4, 0.85)}/>
  `),

  /** Compass / locator reticle (AG-9 edge pip & mobile locate button). */
  'art-locate': def(`
    <circle cx="12" cy="12" r="8.2" fill="${BLUE}" ${ol()}/>
    <circle cx="12" cy="12" r="5" fill="#1d2433" opacity=".32"/>
    <polygon points="12,5.6 15,12 12,11 9,12" fill="${GOLD}"/>
    <polygon points="12,18.4 15,12 12,13 9,12" fill="#ffffff"/>
    <circle cx="12" cy="12" r="1.4" fill="#ffffff" stroke="${INK}" stroke-width="1.2"/>
  `),
} satisfies Record<string, ArtDef>;
