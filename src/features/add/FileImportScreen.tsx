// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Import a Paprika file: choose, see what is in it, save the new ones. Recpy's own export is such a file, so this is the restore path. */
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Body, Label, Screen, Slab, useTheme } from '@goose/ui-native'
import { useRepos } from '../../app/_db'
import { importPaprika } from '../../import/paprika'
import type { ImportedRecipe } from '../../import/types'
import { fflateCodec } from '../files/codec'
import { files } from '../files/files'
import { routes } from '../shared/nav'
import { TopBar, useGoBack } from '../recipes/parts'
import { paprikaSaveLabel, paprikaSummary } from './paprikaSummary'
import { saveImported } from './saveImports'
import { DishTitle } from '../cook/ui'

const ACCEPT = ['application/zip', 'application/x-zip-compressed', 'application/octet-stream', 'application/x-gzip', 'application/gzip']

type State =
  | { name: 'idle' }
  | { name: 'reading' }
  | { name: 'summary'; fresh: ImportedRecipe[]; already: number; unreadable: number; total: number; warnings: string[] }
  | { name: 'saving' }
  | { name: 'error'; message: string }

export function FileImportScreen() {
  const router = useRouter()
  const repos = useRepos()
  const { palette } = useTheme()
  const goBack = useGoBack(routes.you())
  const [state, setState] = useState<State>({ name: 'idle' })
  const [details, setDetails] = useState(false)

  const choose = async () => {
    const picked = await files.readPicked(ACCEPT)
    if (!picked) return
    setState({ name: 'reading' })
    try {
      const { recipes, warnings } = await importPaprika(picked.bytes, fflateCodec)
      const fresh: ImportedRecipe[] = []
      for (const r of recipes) {
        const dup = await repos.recipes.findImported(r.source, r.externalId, r.sourceUrl, r.title)
        if (!dup && r.title.trim()) fresh.push(r)
      }
      setState({ name: 'summary', fresh, already: recipes.length - fresh.length, unreadable: warnings.length, total: recipes.length, warnings })
    } catch (e) {
      setState({ name: 'error', message: e instanceof Error ? e.message : String(e) })
    }
  }

  const saveAll = async () => {
    if (state.name !== 'summary') return
    const fresh = state.fresh
    setState({ name: 'saving' })
    await saveImported(repos, files, fresh)
    router.replace(routes.recipes())
  }

  let footer: React.ReactNode
  if (state.name === 'summary') {
    footer = state.fresh.length > 0 ? <Slab label="Save" figure={{ value: paprikaSaveLabel(state.fresh.length) }} steps={[44, 28]} onPress={() => void saveAll()} /> : <Slab variant="ghost" label="Done" figure={{ value: 'Nothing new' }} steps={[44, 28]} onPress={goBack} />
  } else if (state.name === 'saving' || state.name === 'reading') {
    footer = <Slab variant="ghost" label={state.name === 'saving' ? 'Saving' : 'Reading'} figure={{ value: 'One moment' }} steps={[44, 28]} />
  } else footer = <Slab label="Choose" figure={{ value: 'A Paprika file' }} steps={[44, 28]} onPress={() => void choose()} />

  return (
    <Screen scroll footer={footer}>
      <TopBar back="You" onBack={goBack} />
      <Label tone="ink3">Import</Label>
      <DishTitle title="A Paprika file" style={{ marginTop: 8 }} />
      <Body tone="ink2" style={{ marginTop: 12 }}>
        A .paprikarecipes file from the Paprika app, or one made by Recpy’s Export. Recipes already here are left alone.
      </Body>
      {state.name === 'summary' ? (
        <View style={{ marginTop: 24 }}>
          <Body>{paprikaSummary({ recipes: state.total, already: state.already, unreadable: state.unreadable })}</Body>
          {state.warnings.length > 0 ? (
            <View style={{ marginTop: 12 }}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: details }} onPress={() => setDetails((d) => !d)} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}>
                <Label tone="ink2">{details ? 'Hide details' : 'Show details'}</Label>
              </Pressable>
              {details ? state.warnings.map((w) => <Body key={w} size="secondary" tone="ink3" style={{ marginTop: 4 }}>{w}</Body>) : null}
            </View>
          ) : null}
        </View>
      ) : null}
      {state.name === 'error' ? <Body tone="warn" style={{ marginTop: 24 }}>{`Couldn’t read that file. ${state.message}`}</Body> : null}
      <View style={{ height: 1, backgroundColor: palette.hair2, marginTop: 24 }} />
    </Screen>
  )
}
