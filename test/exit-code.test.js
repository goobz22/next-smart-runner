import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

// next-smart-build must answer with what happened to `next build`. `code ?? 0` turned a build ended by a signal
// (the system's out-of-memory kill) into exit 0, so an `&&` chain went on with no build.
const BUILD = fileURLToPath(new URL('../bin/next-smart-build.js', import.meta.url))

/** Runs next-smart-build in a project whose `next` is the given script. */
function build(nextSource) {
  const root = mkdtempSync(join(tmpdir(), 'next-smart-runner-'))
  try {
    const dir = join(root, 'node_modules', 'next', 'dist', 'bin')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'next'), nextSource)
    const { status, signal } = spawnSync(process.execPath, [BUILD], { cwd: root, stdio: 'ignore' })
    return { status, signal }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('a build killed by the system fails', { skip: process.platform === 'win32' }, () => {
  assert.deepEqual(build("process.kill(process.pid, 'SIGKILL')"), { status: 137, signal: null })
})

test('a build that fails keeps its own code', () => {
  assert.deepEqual(build('process.exit(3)'), { status: 3, signal: null })
})

test('a build that finishes passes', () => {
  assert.deepEqual(build('process.exit(0)'), { status: 0, signal: null })
})
