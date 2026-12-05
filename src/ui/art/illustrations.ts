import { WING } from './icons24';
import { duo, hi, INK, ol, sparkle, starPath, type ArtDef } from './ink';

/**
 * Larger menu / modal-header illustrations on a 64-unit grid (shown at ~48–88 px).
 * Outline 2.6 units ≈ 3 px at 72 px.
 */
const V = '0 0 64 64';
const O = ol(2.6);
const def = (body: string): ArtDef => ({ viewBox: V, body });
const shadow = (cx = 32, rx = 20): string =>
  `<ellipse cx="${cx}" cy="58.6" rx="${rx}" ry="3.2" fill="${INK}" opacity=".16"/>`;

const GOLD = '#ffc531';
const GOLD_DK = '#d99a00';

export const ILLUSTRATIONS = {
  /** Vault Shop: round vault door with a gadget bolt badge. */
  'ill-vault-shop': def(`
    ${shadow(30, 22)}
    <circle cx="30" cy="33" r="23" fill="#8fa3bf" ${O}/>
    <path d="M9 39a21.6 21.6 0 0 0 42 0" fill="none" stroke="#6b7f9c" stroke-width="3" stroke-linecap="round"/>
    <circle cx="30" cy="33" r="16.5" fill="#dfe7f1" ${O}/>
    <g fill="${INK}" opacity=".5"><circle cx="49.8" cy="33" r="1.6"/><circle cx="44" cy="47" r="1.6"/><circle cx="30" cy="52.8" r="1.6"/><circle cx="16" cy="47" r="1.6"/><circle cx="10.2" cy="33" r="1.6"/><circle cx="16" cy="19" r="1.6"/><circle cx="30" cy="13.2" r="1.6"/><circle cx="44" cy="19" r="1.6"/></g>
    ${duo('M30 20.4v25.2M17.4 33h25.2', GOLD, 3.4, 2.4)}
    <circle cx="30" cy="33" r="5.8" fill="${GOLD}" ${O}/>
    <circle cx="30" cy="33" r="2" fill="${GOLD_DK}"/>
    <path d="M13.6 24.6a19 19 0 0 1 9.6-8.8" ${hi(2.6, 0.85)}/>
    <circle cx="50" cy="14" r="10.6" fill="#2f80ff" ${O}/>
    <path d="M52.2 6.4 45.4 15.6h4.4l-1.3 7.2 7-9.6h-4.5z" fill="${GOLD}" ${ol(1.9)}/>
  `),

  /** Shoe Shop: big winged sneaker with speed lines. */
  'ill-shoe-shop': def(`
    ${shadow(34, 24)}
    <path d="M2.4 37h7M1.6 44h6M4 30h5" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" opacity=".45"/>
    <g transform="translate(1.4 5) scale(2.3)">
      <path d="${WING}" fill="#fff" ${ol(1.15)}/>
      <path d="M5.4 6.2c.9.9 2 1.4 3.2 1.6M4.4 9.2c1.2.5 2.4.7 3.8.6" fill="none" stroke="#b9c6d8" stroke-width=".9" stroke-linecap="round"/>
    </g>
    <path d="M13.4 47.6V30.6c0-2.6 2.3-4.3 4.8-3.4l7 2.6c1.6.6 3.3.1 4.3-1.3l2.6-3.4c1.1-1.4 3.1-1.7 4.5-.6l11.8 8.2c6.4 2.8 9.8 7 9.8 12.4v2.5z" fill="#2fa4ff" ${O}/>
    <path d="M17.6 31.8l7 2.6" ${hi(2.6, 0.85)}/>
    ${duo('M18.4 43l7-4.4.6 3.4 8-5.2', GOLD, 2.8, 1.8)}
    <path d="M32.4 31l3 2.2M36 28.4l3 2.2M39.6 26.4l2.6 2" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M45.4 38.6c5 .7 9.4 3 12.2 6.8" fill="none" stroke="#1b5fd1" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M9.6 46.6h50.6v4.4c0 2-1.6 3.6-3.6 3.6H13.2c-2 0-3.6-1.6-3.6-3.6z" fill="#fff" ${O}/>
    <path d="M13.4 50.8h43" stroke="#ff3b4e" stroke-width="2.6" stroke-linecap="round"/>
  `),

  /** Aura Shop: orb wrapped in two glowing rings. */
  'ill-aura-shop': def(`
    ${shadow(32, 16)}
    <g transform="rotate(-16 32 32)">${duo('M8 32a24 9 0 0 1 48 0', '#ffd34d', 3.4, 2.2)}</g>
    <g transform="rotate(16 32 32)">${duo('M8 32a24 9 0 0 1 48 0', '#4fd8ff', 3.4, 2.2)}</g>
    <circle cx="32" cy="32" r="13" fill="#b05bff" ${O}/>
    <path d="M20.4 36.4a12.4 12.4 0 0 0 23.2 0" fill="none" stroke="#7a32d9" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="27.4" cy="26.6" r="3.4" fill="#fff" opacity=".8"/>
    <g transform="rotate(-16 32 32)">${duo('M8 32a24 9 0 0 0 48 0', '#ffd34d', 3.4, 2.2)}</g>
    <g transform="rotate(16 32 32)">${duo('M8 32a24 9 0 0 0 48 0', '#4fd8ff', 3.4, 2.2)}</g>
    ${sparkle(52, 10, 5.4, '#fff3a0', 1.8)}
    ${sparkle(10.6, 11.4, 3.6, '#fff', 1.4)}
    ${sparkle(55, 51, 3, '#fff', 1.4)}
  `),

  /** Book & Quests: open book with bookmark and a check badge. */
  'ill-quests': def(`
    ${shadow(32, 24)}
    <path d="M5 21v31c9-3.4 18-3 27 1.2 9-4.2 18-4.6 27-1.2V21z" fill="#2f80ff" ${O}/>
    <path d="M8 17.6c8-3 16-2.6 24 1.6v31c-8-4-16-4.4-24-1.4z" fill="#fff" ${O}/>
    <path d="M56 17.6c-8-3-16-2.6-24 1.6v31c8-4 16-4.4 24-1.4z" fill="#fff" ${O}/>
    <path d="M12 26.4c4.6-1.2 9.4-1 14 .8M12 32.4c4.6-1.2 9.4-1 14 .8M12 38.4c4.6-1.2 9.4-1 14 .8" fill="none" stroke="#c5d0de" stroke-width="2.2" stroke-linecap="round"/>
    <path d="${starPath(44, 35, 7, 3.2)}" fill="${GOLD}" ${ol(2.2)}/>
    <path d="M36 18.6v12l3-2.4 3 2.4V17.6" fill="#ff3b4e" ${ol(2)}/>
    <circle cx="51" cy="13" r="9" fill="#3ddc5f" ${O}/>
    ${duo('M46.8 13.2l2.8 2.8 5-5.4', '#fff', 2.6, 1.4)}
  `),

  /** Black Market: mystery crate under a crescent moon. */
  'ill-black-market': def(`
    ${shadow(32, 22)}
    <path d="M32 9.4 55 19.8 32 30.2 9 19.8z" fill="#c08bff" ${O}/>
    <path d="M9 19.8 32 30.2v24.6L9 44.4z" fill="#8a3ff0" ${O}/>
    <path d="M55 19.8 32 30.2v24.6L55 44.4z" fill="#6a24c9" ${O}/>
    ${duo('M20.5 14.6 43.5 25V49.6', GOLD, 3.4, 2)}
    <path d="M14 19.8 30.6 12.3" ${hi(2.2, 0.7)}/>
    ${duo('M16.6 33.4c.4-2 2-3.2 4-3 2.2.2 3.6 1.8 3.4 3.6-.3 2.6-3.6 2.8-3.8 5.4', GOLD, 2.8, 1.8)}
    <circle cx="20.2" cy="44" r="2" fill="${GOLD}" ${ol(1.6)}/>
    <path d="M14 2.6a6.2 6.2 0 1 0 5.2 9.4 4.8 4.8 0 0 1-5.2-9.4z" fill="#ffe066" ${ol(2)}/>
    ${sparkle(55.6, 8, 3.6, '#fff', 1.4)}
  `),

  /** Daily Chest: gold-banded treasure chest. */
  'ill-daily-chest': def(`
    ${shadow(32, 25)}
    ${sparkle(32, 6.4, 4.4, '#fff3a0', 1.6)}
    ${sparkle(9, 12, 3, '#fff', 1.3)}
    ${sparkle(55.4, 11, 3.4, '#fff', 1.3)}
    <rect x="8" y="30" width="48" height="24.4" rx="3.6" fill="#c4692c" ${O}/>
    <path d="M8.6 42h46.8" stroke="${INK}" stroke-width="2" opacity=".3"/>
    <path d="M11 50.6h42" stroke="#9a4d1c" stroke-width="3" stroke-linecap="round"/>
    <path d="M8 31v-8.4C8 16.8 12.8 12 18.6 12h26.8C51.2 12 56 16.8 56 22.6V31z" fill="#e0843f" ${O}/>
    <path d="M13 23c0-3.4 2.6-6 6-6h7" ${hi(2.6, 0.6)}/>
    <rect x="14.6" y="12.4" width="5.2" height="42" fill="${GOLD}" ${ol(2.2)}/>
    <rect x="44.2" y="12.4" width="5.2" height="42" fill="${GOLD}" ${ol(2.2)}/>
    <rect x="6.4" y="28.4" width="51.2" height="5.2" rx="2" fill="${GOLD}" ${O}/>
    <rect x="26.4" y="25" width="11.2" height="13.4" rx="2.6" fill="#ffd966" ${O}/>
    <circle cx="32" cy="30.2" r="1.9" fill="${INK}"/>
    <path d="M32 30.8v3.6" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
  `),

  /** Leaderboard: trophy on a podium. */
  'ill-leaderboard': def(`
    ${shadow(32, 26)}
    ${sparkle(9, 30, 3.2, '#fff3a0', 1.3)}
    ${sparkle(55.4, 34, 2.8, '#fff', 1.2)}
    <rect x="6" y="42" width="17" height="14" rx="2" fill="#9fd2ff" ${O}/>
    <rect x="41" y="46" width="17" height="10" rx="2" fill="#ffc7a1" ${O}/>
    <rect x="21" y="36" width="22" height="20" rx="2" fill="#2f80ff" ${O}/>
    ${duo('M30.4 42.2l2.2-1.4v9', '#fff', 2.4, 1.6)}
    <path d="M21.6 11h-3.4c-1 0-1.8.8-1.8 1.8v1.4c0 3 2.4 5.4 5.4 5.4h.6M42.4 11h3.4c1 0 1.8.8 1.8 1.8v1.4c0 3-2.4 5.4-5.4 5.4h-.6" fill="none" ${O}/>
    <path d="M29.2 26.4h5.6l1 4.6h-7.6z" fill="${GOLD_DK}" ${ol(2.2)}/>
    <path d="M21.5 7.6h21v8.8c0 6-4.7 10.6-10.5 10.6S21.5 22.4 21.5 16.4z" fill="${GOLD}" ${O}/>
    <path d="M38.8 9v7.4c0 3.6-2.2 6.6-5.2 7.8" fill="none" stroke="${GOLD_DK}" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M25.4 11.2v4.4" ${hi(2.4, 0.9)}/>
    <path d="${starPath(32, 16.4, 4.4, 2)}" fill="#fff" ${ol(1.4)}/>
    <rect x="25" y="30.6" width="14" height="5.4" rx="1.6" fill="${GOLD}" ${ol(2.2)}/>
  `),

  /** Rebirth: swirling portal with orbiting arrows. */
  'ill-rebirth': def(`
    ${shadow(32, 18)}
    <circle cx="32" cy="32" r="19" fill="#7a32d9" ${O}/>
    <circle cx="32" cy="32" r="13.4" fill="#a35bff"/>
    <circle cx="32" cy="32" r="8" fill="#d9b3ff"/>
    <path d="M32 18.6a13.4 13.4 0 0 1 13.4 13.4M32 45.4A13.4 13.4 0 0 1 18.6 32" fill="none" stroke="#e7ccff" stroke-width="2" stroke-linecap="round"/>
    <path d="${starPath(32, 32.6, 7.6, 3.4)}" fill="${GOLD}" ${ol(2)}/>
    ${duo('M54.6 23.8A24 24 0 0 0 18.2 12.3', '#ffd34d', 3, 2.2)}
    ${duo('M9.4 40.2a24 24 0 0 0 36.4 11.5', '#ffd34d', 3, 2.2)}
    <path d="M13.6 15.6 21.6 15.2 16.6 8z" fill="#ffd34d" ${ol(2)}/>
    <path d="M50.4 48.4 42.4 48.8 47.4 56z" fill="#ffd34d" ${ol(2)}/>
  `),

  /** Pets: speckled egg cracking open with a paw badge. */
  'ill-pets': def(`
    ${shadow(30, 18)}
    <path d="M30 5.6c10.6 0 18.6 15.6 18.6 27.8 0 11-8 18.6-18.6 18.6S11.4 44.4 11.4 33.4C11.4 21.2 19.4 5.6 30 5.6z" fill="#fff4dc" ${O}/>
    <circle cx="22" cy="22" r="3.2" fill="#7ad8ff"/>
    <circle cx="37" cy="16.6" r="2.4" fill="${GOLD}"/>
    <circle cx="39.6" cy="40.4" r="3.6" fill="#7ad8ff"/>
    <circle cx="20" cy="42.4" r="2.2" fill="${GOLD}"/>
    <path d="M42.6 44.4A17.4 17.4 0 0 1 30 49.6" fill="none" stroke="#e8d3a8" stroke-width="3" stroke-linecap="round"/>
    <path d="M12.2 30.6l5 2.8 4-4 4.6 3.6 4.4-4 4.6 3.6 4.4-3.8 4.8 2.6" fill="none" ${ol(2.4)}/>
    <path d="M20.4 15.4c1.6-2.8 3.6-4.6 6-5.4" ${hi(2.6, 0.9)}/>
    <circle cx="49.4" cy="48.4" r="11" fill="#3ddc5f" ${O}/>
    <use href="#sd-icon-art-paw" x="41" y="40" width="16.8" height="16.8"/>
  `),

  /** Settings: interlocking cogs. */
  'ill-settings': def(`
    ${shadow(32, 22)}
    <path d="M23.2 12.2L23.7 7.1L28.3 7.1L28.8 12.2L34 14.1L37.6 10.5L41.2 13.5L38.3 17.7L41 22.5L46.1 22.1L47 26.7L42 28L41 33.5L45.2 36.4L42.9 40.5L38.3 38.3L34 41.9L35.3 46.8L30.9 48.4L28.8 43.8L23.2 43.8L21.1 48.4L16.7 46.8L18 41.9L13.7 38.3L9.1 40.5L6.8 36.4L11 33.5L10 28L5 26.7L5.9 22.1L11 22.5L13.7 17.7L10.8 13.5L14.4 10.5L18 14.1Z" fill="#94a3b8" ${ol(2.4)}/>
    <circle cx="26" cy="28" r="10" fill="#cbd5e1" ${ol(2.4)}/>
    <circle cx="26" cy="28" r="4.4" fill="#fff" ${ol(2.4)}/>
    <path d="M18.4 22.6a9 9 0 0 1 4.8-3.8" ${hi(2.6, 0.95)}/>
    <path d="M45 37.2L45.2 33.6L48.8 33.6L49 37.2L52.6 39L55.6 36.9L57.8 39.7L55.1 42.1L56 46L59.5 47L58.7 50.5L55.1 49.9L52.6 53L54 56.4L50.8 57.9L49 54.8L45 54.8L43.2 57.9L40 56.4L41.4 53L38.9 49.9L35.3 50.5L34.5 47L38 46L38.9 42.1L36.2 39.7L38.4 36.9L41.4 39Z" fill="${GOLD}" ${ol(2.4)}/>
    <circle cx="47" cy="46" r="3.6" fill="#fff" ${ol(2.2)}/>
  `),

  /** Inventory / Bag & Menu: stuffed backpack with a relic peeking out. */
  'ill-inventory': def(`
    ${shadow(32, 22)}
    ${duo('M23.6 15v-3.4a8.4 8.4 0 0 1 16.8 0V15', '#c4692c', 3, 2.4)}
    <path d="M32 5.4l5.6 6.6L32 18.6 26.4 12z" fill="${GOLD}" ${ol(2.4)}/>
    <rect x="12" y="14" width="40" height="42" rx="12" fill="#ff8a3d" ${O}/>
    <path d="M15.4 46.4c0 4.4 3.6 7.4 8 7.4h17.2c4.4 0 8-3 8-7.4" fill="none" stroke="#e0601a" stroke-width="3" stroke-linecap="round"/>
    <path d="M12.4 26c0-6.6 5.4-12 12-12h15.2c6.6 0 12 5.4 12 12v2.6c-6 2.4-12.6 3.4-19.6 3.4S18.4 30.9 12.4 28.6z" fill="#ff9f5c" ${O}/>
    <rect x="20" y="36.4" width="24" height="13.6" rx="4.4" fill="#ffb27a" ${O}/>
    <path d="M20.6 41.6h22.8" stroke="${INK}" stroke-width="2"/>
    <rect x="29" y="27.4" width="6" height="7.6" rx="1.6" fill="${GOLD}" ${ol(2)}/>
    <path d="M18 22c1.6-2.6 4-4 7-4.4" ${hi(2.6, 0.75)}/>
  `),

  /** Map toggle: folded map with a pin. */
  'ill-map': def(`
    ${shadow(32, 24)}
    <path d="M6 14.6l16-5v41l-16 5z" fill="#9fd2ff" ${O}/>
    <path d="M22 9.6l20 5v41l-20-5z" fill="#c8f0c0" ${O}/>
    <path d="M42 14.6l16-5v41l-16 5z" fill="#9fd2ff" ${O}/>
    <path d="M10.4 44.6c6-2 10-10 18-8s9.6-11 16.4-13" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="3.4 3.4"/>
    <path d="M46.4 6.6c-5 0-8.6 3.6-8.6 8.4 0 6 8.6 13.6 8.6 13.6S55 21 55 15c0-4.8-3.6-8.4-8.6-8.4z" fill="#ff3b4e" ${O}/>
    <circle cx="46.4" cy="15" r="3" fill="#fff" ${ol(2)}/>
  `),

  /** Emote: heart speech bubble. */
  'ill-emote': def(`
    ${shadow(30, 18)}
    <path d="M32 7c13.8 0 24 8.6 24 19.6S45.8 46.2 32 46.2c-2.4 0-4.6-.2-6.8-.7L13 53.4l2.6-10.6C10.8 39.2 8 33.2 8 26.6 8 15.6 18.2 7 32 7z" fill="#ffd34d" ${O}/>
    <path d="M32 36.4s-10-6-10-12.4c0-3.4 2.6-5.8 5.6-5.8 2 0 3.6 1 4.4 2.6.8-1.6 2.4-2.6 4.4-2.6 3 0 5.6 2.4 5.6 5.8 0 6.4-10 12.4-10 12.4z" fill="#ff3d9a" ${ol(2.4)}/>
    <path d="M15.4 22.4c1.6-4.4 5.4-7.6 10.6-9" ${hi(2.6, 0.8)}/>
    ${sparkle(53, 9.6, 4.2, '#fff', 1.6)}
  `),

  /** Vault House (AG-2): stepped multi-floor tower with marble columns & neon crown. */
  'ill-vault-house': def(`
    ${shadow(32, 25)}
    <rect x="10" y="36" width="44" height="20" rx="3" fill="#e0843f" ${O}/>
    <rect x="14" y="21" width="36" height="16" rx="2.5" fill="#dfe7f1" ${O}/>
    <rect x="20" y="9" width="24" height="13" rx="2.5" fill="${GOLD}" ${O}/>
    <path d="M18 9h28l-3-4.6H21z" fill="#2fd6ff" ${O}/>
    <rect x="26" y="42" width="12" height="14" rx="5.5" fill="#1d2433"/>
    <circle cx="34.5" cy="49" r="1.5" fill="${GOLD}"/>
    <rect x="14.5" y="41" width="7" height="7" rx="1.5" fill="#7ee8ff" ${ol(1.8)}/>
    <rect x="42.5" y="41" width="7" height="7" rx="1.5" fill="#7ee8ff" ${ol(1.8)}/>
    <rect x="19" y="25" width="7" height="7" rx="1.5" fill="#ffd966" ${ol(1.8)}/>
    <rect x="38" y="25" width="7" height="7" rx="1.5" fill="#ffd966" ${ol(1.8)}/>
    <circle cx="32" cy="15.5" r="3.6" fill="#fff" ${ol(1.8)}/>
    ${sparkle(54, 12, 4, '#2fd6ff', 1.5)}
    ${sparkle(10, 18, 3.2, '#fff3a0', 1.4)}
  `),
} satisfies Record<string, ArtDef>;
