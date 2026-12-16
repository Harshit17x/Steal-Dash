import { PET_BY_ID, type EggTierId, type PetVariant } from '../../data/petConfig';

const ink = '#162648';
const gold = '#ffca38';

export function eggPortrait(tier: EggTierId): string {
  const [shell, trim] = {
    common: ['#fff3cb', '#fa8750'],
    rare: ['#4289ff', '#61f8ff'],
    mythic: ['#923cda', '#ff80ee'],
  }[tier];
  return `<svg class="egg-portrait" viewBox="0 0 120 128" aria-hidden="true" stroke="${ink}" stroke-width="4" stroke-linejoin="round">
    <ellipse cx="60" cy="117" rx="43" ry="7" fill="#11284c22" stroke="none"/>
    ${tier === 'common' ? '' : `<path fill="${trim}" d="M40 67Q22 63 5 42Q3 83 39 89M80 67Q98 63 115 42Q117 83 81 89"/>`}
    <path fill="${shell}" d="M60 12C35 12 19 55 19 79C19 131 101 131 101 79C101 55 85 12 60 12Z"/>
    <path fill="#37236c42" stroke="none" d="M70 16C89 45 106 96 40 111C96 130 123 75 80 23Z"/>
    <g fill="${trim}" stroke="none">
      <circle cx="46" cy="49" r="9"/><circle cx="74" cy="36" r="6"/><circle cx="86" cy="54" r="5"/>
      <circle cx="41" cy="98" r="6"/><circle cx="73" cy="101" r="8"/>
    </g>
    <path d="M33 51Q37 34 51 26" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"/>
    <path fill="${gold}" d="M18 66Q60 76 102 66L103 81Q60 91 17 81Z"/>
    <path fill="${trim}" d="M60 57L78 75L60 94L42 75Z"/>
    <path fill="#fff" stroke="none" d="M60 63L63 72L71 75L63 78L60 87L57 78L49 75L57 72Z"/>
    ${tier === 'mythic' ? `<path fill="${gold}" d="M39 6L52 16L60 2L69 16L81 6L76 25H44Z"/>` : ''}
  </svg>`;
}

export function petPortrait(id: string, variant: PetVariant = 'normal'): string {
  const dog = id === 'blocky_pup', cat = id === 'mint_kitty' || id === 'sun_lynx', bird = id === 'cyber_falcon' || id === 'lunar_owl';
  const trim = dog ? '#9d4929' : cat ? '#0f9c88' : '#493278';
  const coat = variant === 'golden' ? gold : variant === 'diamond' ? '#76f6ff' :
    variant === 'rainbow' ? '#ff6fb8' : PET_BY_ID[id]?.accentColor ?? '#6ce5ff';
  const face = `<g fill="${coat}">
    ${cat ? '<path d="M17 49L19 12L47 30H73L101 12L103 49Z"/><path fill="#ff96ab" stroke="none" d="M24 39V22L40 33M96 39V22L80 33"/>' :
      !dog && !bird ? `<path fill="${id === 'void_wyrm' ? '#78edff' : gold}" d="M24 51Q8 40 10 7L46 34M96 51Q112 40 110 7L74 34"/>` :
      bird ? '<path d="M42 37L36 9L59 23L82 6L80 32"/>' : ''}
    <path d="M60 22Q103 22 103 64C103 107 17 107 17 64Q17 22 60 22Z"/>
    ${dog ? `<path fill="${trim}" d="M32 29C6 20 -5 85 19 70Q29 62 32 29ZM88 29C114 20 125 85 101 70Q91 62 88 29Z"/>` : ''}
    <path stroke="none" fill="#fff5d9" d="M27 62Q35 43 60 62Q85 43 93 62C102 103 18 103 27 62Z"/>
    ${bird ? `<path fill="${trim}" d="M25 41L54 51L45 42ZM95 41L66 51L75 42Z"/><path fill="${gold}" d="M48 68L60 61L72 68L60 84Z"/>` :
      '<path d="M49 76Q55 84 60 75Q65 84 71 76" fill="none" stroke-linecap="round"/><path fill="#192440" d="M54 67H66L60 73Z"/>'}
    <g stroke="none"><g fill="${ink}"><ellipse cx="40" cy="60" rx="7" ry="10"/><ellipse cx="80" cy="60" rx="7" ry="10"/></g>
    <g fill="#fff"><circle cx="38" cy="56" r="3"/><circle cx="78" cy="56" r="3"/></g>
    <g fill="#ff9291"><ellipse cx="34" cy="73" rx="6" ry="3"/><ellipse cx="86" cy="73" rx="6" ry="3"/></g></g>
    ${cat ? '<path d="M14 68L3 64M16 75L6 80M106 68L117 64M104 75L114 80"/>' : ''}
  </g>`;
  const drone = `<path d="M22 61V34M98 61V34M60 51V15"/><g fill="${coat}"><circle cx="60" cy="12" r="7"/><ellipse cx="22" cy="32" rx="19" ry="6"/><ellipse cx="98" cy="32" rx="19" ry="6"/><rect x="15" y="41" rx="22" width="90" height="47"/></g><rect fill="${ink}" x="26" y="48" rx="14" width="68" height="31"/><path d="M46 60V68M74 60V68" stroke="#9affff" stroke-linecap="round" stroke-width="9"/>`;
  return `<svg class="pet-portrait" viewBox="0 0 120 106" stroke="${ink}" stroke-width="4" stroke-linejoin="round" aria-hidden="true">
    <ellipse fill="#15294c22" stroke="none" cx="60" cy="95" rx="36" ry="6"/>
    ${id === 'spark_drone' ? drone : id === 'glitch_hydra' ?
      `<g transform="translate(0 21) scale(.44)">${face}</g><g transform="translate(67 21) scale(.44)">${face}</g><g transform="translate(19 30) scale(.68)">${face}</g>` : face}
    ${id === 'sun_lynx' ? '<path fill="#ffdf61" d="M43 35L36 14L52 23L60 5L68 23L84 14L77 35Z"/><path fill="#ff555a" d="M60 24L67 32L60 40L53 32Z"/>' : ''}
    ${id === 'lunar_owl' ? '<g fill="none" stroke="#ffe391"><circle cx="40" cy="60" r="17"/><circle cx="80" cy="60" r="17"/></g><path fill="#ffe391" d="M60 18Q41 33 64 44L75 35Q53 37 60 18Z"/>' : ''}
    ${variant !== 'normal' ? `<path fill="${gold}" d="M60 2L70 15L60 28L50 15Z"/>` : ''}
  </svg>`;
}
