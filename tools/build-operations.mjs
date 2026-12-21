import { build } from 'esbuild'
await build({
  entryPoints: ['supabase/functions/tiltich-operations/index.ts'],
  platform: 'neutral',
  format: 'esm',
  target: 'es2022',
  bundle: true,
  outfile: 'supabase/.build/tiltich-operations.mjs',
})
