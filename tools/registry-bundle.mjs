import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

// Use the native binary installed with the pinned esbuild package.
// No package manager, automatic downloads or shell interpolation.
const require = createRequire(import.meta.url)
const binary = require.resolve(
  '@esbuild/' +
    process.platform +
    '-' +
    process.arch +
    (process.platform === 'win32' ? '/esbuild.exe' : '/bin/esbuild'),
)

export function bundle(entry, output, options = []) {
  const result = spawnSync(
    binary,
    [
      entry,
      '--bundle',
      '--target=es2022',
      '--legal-comments=inline',
      '--log-level=warning',
      '--outfile=' + output,
      ...options,
    ],
    { stdio: 'inherit', windowsHide: true },
  )
  if (result.error) throw result.error
  if (result.status !== 0) throw Error('Failed to bundle ' + entry)
}
