import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { build } from 'esbuild';
import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build as viteBuild } from 'vite';

const root = new URL('..', import.meta.url);
const dist = new URL('dist/', root);
const path = (rel) => fileURLToPath(new URL(rel, root));

await rm(dist, { recursive: true, force: true });

await viteBuild({
  configFile: false,
  root: path('src/panel'),
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path('src') } },
  build: {
    outDir: path('dist/panel'),
    emptyOutDir: false,
    target: 'chrome123',
    sourcemap: true,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 1024,
    rolldownOptions: {
      input: { panel: path('src/panel/main.tsx') },
      checks: { emptyImportMeta: false },
      output: {
        format: 'iife',
        entryFileNames: '[name].js',
        assetFileNames: ({ names }) => (names[0]?.endsWith('.css') ? 'panel.css' : 'assets/[name]-[hash][extname]'),
      },
    },
  },
});

await build({
  entryPoints: { background: path('src/background.ts'), overlay: path('src/overlay.ts') },
  outdir: path('dist'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'chrome123',
  minify: true,
  sourcemap: true,
  logLevel: 'info',
});

for (const [from, to] of [
  ['src/manifest.json', 'manifest.json'],
  ['src/panel/panel.html', 'panel/panel.html'],
  ['icons', 'icons'],
]) {
  await cp(new URL(from, root), new URL(to, dist), { recursive: true });
}
