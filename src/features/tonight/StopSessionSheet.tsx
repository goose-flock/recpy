// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { ConfirmSheet } from '@/features/cook/ui'

/** "Stop cooking Chicken coconut curry? Its timers stop." (Tonight's quiet row, Cook's menu). */
export function StopSessionSheet({ visible, title, onKeep, onStop }: { visible: boolean; title: string; onKeep: () => void; onStop: () => void }) {
  return (
    <ConfirmSheet
      visible={visible}
      title={`Stop cooking ${title}?`}
      body="Its timers stop."
      cancelLabel="Keep cooking"
      confirmLabel="Stop"
      onCancel={onKeep}
      onConfirm={onStop}
    />
  )
}
