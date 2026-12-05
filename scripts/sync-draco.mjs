import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const srcDir = resolve(rootDir, 'node_modules/three/examples/jsm/libs/draco/gltf');
const dstDir = resolve(rootDir, 'public/draco');

const files = ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js'];

if (!existsSync(srcDir)) {
  console.error(`Missing Three.js Draco directory at ${srcDir}`);
  process.exit(1);
}

mkdirSync(dstDir, { recursive: true });

for (const file of files) {
  const src = resolve(srcDir, file);
  const dst = resolve(dstDir, file);
  if (!existsSync(src)) {
    console.error(`Missing Draco decoder file: ${src}`);
    process.exit(1);
  }
  copyFileSync(src, dst);
  console.log(`Synced ${file} -> public/draco/${file}`);
}
