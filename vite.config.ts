import { defineConfig, type Plugin } from 'vite';

/**
 * three r187's DRACOLoader references its bundled decoders with
 * `new URL('../libs/draco/…', import.meta.url)`, so Vite emits ~1.3 MB of
 * duplicate decoder files even though LevelLoader loads the copy shipped in
 * public/draco via setDecoderPath('./draco/'). Point those defaults at the
 * public copy instead so only one decoder is shipped.
 */
function dedupeDracoDecoder(): Plugin {
  const pattern = /new URL\(\s*['"]\.\.\/libs\/draco\/(?:gltf\/)?([\w.]+)['"]\s*,\s*import\.meta\.url\s*\)\.toString\(\)/g;
  return {
    name: 'dedupe-draco-decoder',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('DRACOLoader')) return null;
      if (!pattern.test(code)) return null;
      pattern.lastIndex = 0;
      return { code: code.replace(pattern, (_m, file: string) => JSON.stringify(`./draco/${file}`)), map: null };
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [dedupeDracoDecoder()],
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'three';
          }
          return undefined;
        },
      },
    },
  },
});
