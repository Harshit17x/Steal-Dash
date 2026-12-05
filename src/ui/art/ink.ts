/**
 * Shared drawing vocabulary for the Steal & Dash SVG art set.
 *
 * Style rules (keep every new piece consistent):
 *  - Thick dark outline in INK; 2 units on the 24-unit grid, 2.6–3 units on the 64-unit grid.
 *  - Bright flat base fill, a white top highlight, a darker bottom/side shade.
 *  - No gradients or filters: flat shapes stay crisp at 16–96 px and render identically
 *    when referenced through `<use>` from the inline sprite.
 */
export const INK = '#1d2433';

export interface ArtDef {
  viewBox: string;
  body: string;
  /** Optional preserveAspectRatio for stretchable decorations. */
  par?: string;
}

/** Outline attributes in viewBox units. */
export const ol = (w = 2): string =>
  `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;

/** White highlight stroke (top-left glint). */
export const hi = (w = 1.6, o = 0.75): string =>
  `fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-opacity="${o}"`;

/** Dollar glyph centred at (cx, cy), scaled so s=1 fits a ~6.5 unit tall coin face. */
export const dollar = (cx: number, cy: number, s = 1, w = 1.6): string =>
  `<path transform="translate(${cx} ${cy}) scale(${s})" d="M0-3.3v6.6M1.7-1.9C1.5-2.5.9-2.8 0-2.8c-1 0-1.7.5-1.7 1.2 0 1.7 3.5 1 3.5 2.7 0 .8-.8 1.3-1.8 1.3-.9 0-1.6-.4-1.8-1.1" fill="none" stroke="${INK}" stroke-width="${w / s}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Four-point sparkle centred at (cx, cy) with radius r. */
export const sparkle = (cx: number, cy: number, r: number, fill = '#fff', w = 0): string => {
  const n = (v: number): string => String(Math.round(v * 100) / 100);
  const k = r * 0.28;
  const d = `M${n(cx)} ${n(cy - r)}Q${n(cx + k)} ${n(cy - k)} ${n(cx + r)} ${n(cy)}Q${n(cx + k)} ${n(cy + k)} ${n(cx)} ${n(cy + r)}Q${n(cx - k)} ${n(cy + k)} ${n(cx - r)} ${n(cy)}Q${n(cx - k)} ${n(cy - k)} ${n(cx)} ${n(cy - r)}Z`;
  return `<path d="${d}" fill="${fill}"${w > 0 ? ` ${ol(w)}` : ''}/>`;
};

/** Paint a stroked path twice: thick ink underlay + coloured core (chunky outlined line). */
export const duo = (d: string, color: string, core = 2.4, outline = 2): string =>
  `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${core + outline * 2}" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${core}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** n-point star path centred at (cx, cy). */
export function starPath(cx: number, cy: number, R: number, r: number, n = 5): string {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = ((-90 + (i * 180) / n) * Math.PI) / 180;
    const rr = i % 2 ? r : R;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)} ${(cy + Math.sin(a) * rr).toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
}
