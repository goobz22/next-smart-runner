/* eslint-disable no-console */

import { lstat, stat, readdir } from 'fs/promises'
import { spawn } from 'child_process'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { constants } from 'node:os'
import process from 'node:process'

const __dirname = dirname(fileURLToPath(import.meta.url))
const packageRoot = resolve(__dirname, '..')

async function isSymlink(path) {
  try {
    const stats = await lstat(path)
    return stats.isSymbolicLink()
  } catch {
    return false
  }
}

async function discoverSymlinkedModules(projectRoot = process.cwd()) {
  const nodeModulesPath = resolve(projectRoot, 'node_modules')
  let entries

  try {
    entries = await readdir(nodeModulesPath, { withFileTypes: true })
  } catch {
    return []
  }

  const found = []

  for (const entry of entries) {
    const fullPath = resolve(nodeModulesPath, entry.name)

    if (await isSymlink(fullPath)) {
      found.push(entry.name)
      continue
    }

    const isScope = entry.isDirectory?.() && entry.name.startsWith('@')

    if (!isScope) {
      continue
    }

    let scopedEntries
    try {
      scopedEntries = await readdir(fullPath, { withFileTypes: true })
    } catch {
      continue
    }

    for (const scoped of scopedEntries) {
      const scopedPath = resolve(fullPath, scoped.name)
      if (await isSymlink(scopedPath)) {
        found.push(`${entry.name}/${scoped.name}`)
      }
    }
  }

  return found
}

export async function detectSymlinkedPackages(candidates = []) {
  const projectRoot = process.cwd()

  if (!Array.isArray(candidates) || candidates.length === 0) {
    return await discoverSymlinkedModules(projectRoot)
  }

  const normalized = candidates
    .map((pkg) => pkg.trim())
    .filter((pkg) => pkg.length > 0)

  const results = await Promise.all(
    normalized.map(async (pkg) => {
      const segments = pkg.split('/')
      const symlinkPath = resolve(projectRoot, 'node_modules', ...segments)
      return (await isSymlink(symlinkPath)) ? pkg : null
    }),
  )

  return results.filter(Boolean)
}

export async function resolveNextBinary(projectRoot = process.cwd()) {
  const scriptCandidates = [
    ['node_modules', 'next', 'dist', 'bin', 'next'],
    ['node_modules', 'next', 'dist', 'bin', 'next.js'],
  ]

  for (const parts of scriptCandidates) {
    const candidate = resolve(projectRoot, ...parts)
    try {
      await stat(candidate)
      return { command: process.execPath, args: [candidate] }
    } catch {
      // continue to next candidate
    }
  }

  const shim = resolve(
    projectRoot,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'next.cmd' : 'next',
  )

  try {
    await stat(shim)
    if (process.platform === 'win32') {
      return { command: 'cmd.exe', args: ['/c', shim] }
    }

    return { command: shim, args: [] }
  } catch {
    throw new Error('Unable to locate the Next.js CLI. Make sure dependencies are installed.')
  }
}

export function runNext(command, baseArgs, options = {}) {
  const child = spawn(command, baseArgs, {
    stdio: 'inherit',
    cwd: options.cwd ?? process.cwd(),
    env: {
      ...process.env,
      ...options.env,
    },
  })

  child.on('exit', (code, signal) => {
    // A child ended by a signal has no exit code. Report it the way a shell does, never as success.
    process.exit(code ?? 128 + (constants.signals[signal] ?? 0))
  })

  child.on('error', (error) => {
    console.error('Failed to start Next.js:', error)
    process.exit(1)
  })
}

export function resolveProjectRoot(cwd = process.cwd()) {
  return cwd
}

export const packageVersion = async () => {
  const pkg = await import(resolve(packageRoot, 'package.json'), {
    assert: { type: 'json' },
  })
  return pkg.default.version
}

