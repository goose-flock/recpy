// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * App bootstrap data: opens the on-device database once, migrates it, and hands the repositories to every screen
 * through context. Local only, never the network. No seed data: an empty library is empty.
 *
 * Lives in src/app because the spec says so; the default export only keeps Expo Router (which treats every file here
 * as a route) from warning about a missing component. Nobody navigates to it.
 */
import { createContext, createElement, useContext, type ReactNode } from 'react'
import { Redirect } from 'expo-router'
import { openDb, type Db } from '../data/db'
import { createRepos, type Repos } from '../data/repo'
import { publishSettings } from '../features/shared/settingsStore'

export interface AppData {
  db: Db
  repos: Repos
}

let booting: Promise<AppData> | null = null

/** Open and migrate. Runs once per process; every caller shares the same promise. */
export function bootstrapData(): Promise<AppData> {
  booting ??= (async () => {
    const db = await openDb()
    const repos = createRepos(db)
    // Cleanup of rows whose recipe is gone (old deletes, rows that arrive by sync). Every start, on purpose. Never blocks boot.
    await repos.recipes.sweepOrphans().catch((e) => console.warn('sweepOrphans', e))
    publishSettings(await repos.profile.getSettings()) // seeds the live settings value (useSettings) and haptics
    return { db, repos }
  })()
  // A failed boot may be retried by the next call.
  booting.catch(() => {
    booting = null
  })
  return booting
}

const DataContext = createContext<AppData | null>(null)

export function DataProvider({ value, children }: { value: AppData; children?: ReactNode }) {
  return createElement(DataContext.Provider, { value }, children)
}

function useData(): AppData {
  const v = useContext(DataContext)
  if (!v) throw new Error('useRepos/useDb used outside the data provider (src/app/_layout.tsx)')
  return v
}

/** The repositories. Never null: the root layout keeps the splash up until the database is ready. */
export function useRepos(): Repos {
  return useData().repos
}

export function useDb(): Db {
  return useData().db
}

export default function NotARoute() {
  return createElement(Redirect, { href: '/' })
}
