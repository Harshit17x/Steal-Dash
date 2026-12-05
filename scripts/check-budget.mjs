import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distDir = resolve(rootDir, 'dist');

const MAX_TOTAL_BYTES = 12 * 1024 * 1024; // 12 MB target budget
const MAX_AUDIO_BYTES = 1.5 * 1024 * 1024; // 1.5 MB audio cap

function walkFiles(dir) {
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push({ path: full, size: statSync(full).size });
    }
  }
  return results;
}

if (!existsSync(distDir)) {
  console.error('dist/ directory does not exist. Run vite build first.');
  process.exit(1);
}

const files = walkFiles(distDir);
let totalBytes = 0;
let audioBytes = 0;

for (const file of files) {
  totalBytes += file.size;
  const rel = relative(distDir, file.path);
  if (rel.startsWith('assets/audio')) {
    audioBytes += file.size;
  }
}

const requiredPaths = [
  'draco/draco_decoder.wasm',
  'draco/draco_wasm_wrapper.js',
  'assets/models/arena.glb',
  'assets/models/characters.glb',
  'assets/models/relics.glb',
  'assets/textures/palette.png',
];

const missing = requiredPaths.filter((p) => !existsSync(join(distDir, p)));
if (missing.length > 0) {
  console.error('Missing required dist assets:', missing.join(', '));
  process.exit(1);
}

const toMB = (bytes) => (bytes / (1024 * 1024)).toFixed(2);
console.log(`Build audit: ${files.length} files, total = ${toMB(totalBytes)} MB (budget <= 12.00 MB), audio = ${toMB(audioBytes)} MB (budget <= 1.50 MB)`);

const sorted = [...files].sort((a, b) => b.size - a.size).slice(0, 8);
for (const f of sorted) {
  console.log(`  ${(f.size / 1024).toFixed(1).padStart(7)} KB  ${relative(distDir, f.path)}`);
}

if (totalBytes > MAX_TOTAL_BYTES) {
  console.error(`ERROR: Total build size ${toMB(totalBytes)} MB exceeds 12 MB budget!`);
  process.exit(1);
}
if (audioBytes > MAX_AUDIO_BYTES) {
  console.error(`ERROR: Audio size ${toMB(audioBytes)} MB exceeds 1.5 MB budget!`);
  process.exit(1);
}

console.log('Build budget check PASSED.');
