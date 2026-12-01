// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Web: nothing is shared into a web page. Paste instead. */
export type SharedItem = { url: string } | { text: string }

export interface SharedTextApi {
  initial(): Promise<SharedItem | null>
  onShared(cb: (item: SharedItem) => void): () => void
  shareWithoutSelf(message: string, title: string): boolean
}

export const SharedText: SharedTextApi = {
  shareWithoutSelf: () => false,
  initial: async () => null,
  onShared: () => () => {},
}
