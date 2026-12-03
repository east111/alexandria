// npm ci && npm run build regenerates ui/vendor/engine.js from the pinned three.js release.
import { build } from 'esbuild'

await build({
  entryPoints: ['engine.js'],
  outfile: '../ui/vendor/engine.js',
  bundle: true,
  format: 'esm',
  minify: true,
  legalComments: 'eof',
  target: 'es2020',
})
