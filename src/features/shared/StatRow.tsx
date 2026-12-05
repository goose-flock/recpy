// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The cells under a title: `35 MIN · 7 STEPS · 9 INGREDIENTS`. 44 figures over labels, hairline dividers, cells sized to their content. */
import { View } from 'react-native'
import { Figure, Label, useTheme } from '@goose/ui-native'

export interface StatCell {
  /** The figure: `35`, `—` when unknown. */
  value: string
  /** The label under it: `MIN`. */
  label: string
}

export function StatRow({ cells }: { cells: readonly StatCell[] }) {
  const { palette } = useTheme()
  return (
    <View style={{ flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: palette.hair }}>
      {cells.map((c, i) => {
        const first = i === 0
        const last = i === cells.length - 1
        return (
          <View
            key={`${c.label}-${i}`}
            accessible
            accessibilityLabel={c.value === '—' ? `No ${c.label.toLowerCase()} set` : `${c.value} ${c.label}`}
            // Cells size to their content, the last takes the rest: INGREDIENTS never wraps.
            style={[
              { paddingVertical: 12, paddingLeft: first ? 0 : 12, paddingRight: last ? 0 : 12, borderLeftWidth: first ? 0 : 1, borderColor: palette.hair },
              last ? { flex: 1, flexShrink: 1 } : { flexGrow: 0, flexShrink: 0 },
            ]}
          >
            <Figure size="row" value={c.value} />
            <Label numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {c.label}
            </Label>
          </View>
        )
      })}
    </View>
  )
}
