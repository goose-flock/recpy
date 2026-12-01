// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The native-import guard. A native-only module may be imported only from its seam, so every
 * other file stays loadable on web and in Vitest, and `expo export --platform web` keeps working.
 * A seam is a folder or file listed here; a `.web.` file may never import a native module.
 */
const SRC = join(__dirname, '..', '..', '..')
const ROOT = join(SRC, '..')

/** module (or module path fragment) -> files and folders (relative to the repo root) that may import it */
const SEAMS: Record<string, string[]> = {
  'react-native-webview': ['src/features/add/PageWebView.tsx'],
  'expo-clipboard': ['src/features/shared/clipboard.ts'],
  'expo-file-system': ['src/features/files/'],
  'expo-sharing': ['src/features/files/'],
  'expo-document-picker': ['src/features/files/'],
  'expo-image-picker': ['src/features/files/'],
  'expo-keep-awake': ['src/features/shared/keepAwake.ts'],
  'modules/recpy-share-in': ['src/features/add/sharedText.ts'],
  'modules/recpy-timer-service': ['src/features/timers/TimerAlerts.ts'],
  '@goose/data-core/expo': ['src/data/db.ts'],
  '@goose/data-core/node': ['src/data/testDb.ts'],
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) {
      if (name !== 'node_modules' && name !== '__tests__') walk(p, out)
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p)
  }
  return out
}

const IMPORT_RE = /(?:from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)['"]([^'"]+)['"]/g

function importsOf(file: string): string[] {
  const text = readFileSync(file, 'utf8')
  const out: string[] = []
  let m: RegExpExecArray | null
  IMPORT_RE.lastIndex = 0
  while ((m = IMPORT_RE.exec(text))) out.push(m[1])
  return out
}

const files = walk(SRC)

describe('native-import guard', () => {
  it('finds the source tree', () => {
    expect(files.length).toBeGreaterThan(20)
  })

  it('imports each native-only module only from its seam', () => {
    const offenders: string[] = []
    for (const file of files) {
      const rel = relative(ROOT, file).split(sep).join('/')
      for (const spec of importsOf(file)) {
        for (const [mod, seams] of Object.entries(SEAMS)) {
          const hit = spec === mod || spec.startsWith(`${mod}/`) || (mod.startsWith('modules/') && spec.includes(mod))
          if (!hit) continue
          const allowed = seams.some((s) => (s.endsWith('/') ? rel.startsWith(s) : rel === s))
          if (!allowed) offenders.push(`${rel} imports ${spec}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('keeps native modules out of the .web files', () => {
    const offenders: string[] = []
    for (const file of files.filter((f) => /\.web\.tsx?$/.test(f))) {
      const rel = relative(ROOT, file).split(sep).join('/')
      for (const spec of importsOf(file)) {
        if (Object.keys(SEAMS).some((mod) => spec === mod || spec.startsWith(`${mod}/`) || (mod.startsWith('modules/') && spec.includes(mod)))) offenders.push(`${rel} imports ${spec}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('has no seam without a web or stub counterpart for the ones that need it', () => {
    for (const seam of ['src/features/shared/clipboard', 'src/features/timers/TimerAlerts', 'src/features/files/files', 'src/features/add/PageWebView']) {
      const web = files.map((f) => relative(ROOT, f).split(sep).join('/')).some((f) => f.startsWith(`${seam}.web.`))
      expect(web, `${seam} needs a .web file`).toBe(true)
    }
  })
})
