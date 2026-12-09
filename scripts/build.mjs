import { build } from 'esbuild';
import { cp, rm } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const dist = new URL('dist/', root);

await rm(dist, { recursive: true, force: true });

await build({
  entryPoints: {
    background: new URL('src/background.ts', root).pathname,
    'panel/panel': new URL('src/panel/panel.ts', root).pathname,
  },
  outdir: dist.pathname,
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
  ['src/panel/panel.css', 'panel/panel.css'],
  ['icons', 'icons'],
]) {
  await cp(new URL(from, root), new URL(to, dist), { recursive: true });
}
