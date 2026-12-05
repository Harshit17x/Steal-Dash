/**
 * Export live TypeScript COURSES + shellBoxes(K1/K2) to scratchpad/v4_courses.json
 * so Blender (`v4_vaults.py`) stays 100% locked to runtime coordinates.
 */
import { writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { rolldown } from 'rolldown';

const tmpEntry = resolve(process.cwd(), 'scratchpad/_dump_courses_entry.ts');
mkdirSync(resolve(process.cwd(), 'scratchpad'), { recursive: true });
writeFileSync(
  tmpEntry,
  `import { COURSES } from '../src/data/courseConfig';\nimport { shellBoxes } from '../src/data/layoutV4';\nexport default COURSES.map((c) => ({ ...c, shellBoxes: shellBoxes(c) }));\n`
);

try {
  const bundle = await rolldown({ input: tmpEntry });
  const { output } = await bundle.generate({ format: 'cjs' });
  await bundle.close();
  const mod = { exports: {} };
  new Function('module', 'exports', output[0].code)(mod, mod.exports);
  const payload = mod.exports.default ?? mod.exports;
  const outPath = resolve(process.cwd(), 'scratchpad/v4_courses.json');
  writeFileSync(outPath, JSON.stringify(payload, null, 2));
  console.log(`[v4_courses] exported ${payload.length} courses -> ${outPath}`);
} finally {
  try { unlinkSync(tmpEntry); } catch {}
}
