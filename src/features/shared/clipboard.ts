// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Read the clipboard on a tap only (Android shows its "pasted from clipboard" toast then, never at launch). Native seam. */
import * as Clipboard from 'expo-clipboard'

export async function readClipboardText(): Promise<string> {
  try {
    return (await Clipboard.getStringAsync()) ?? ''
  } catch {
    return ''
  }
}
