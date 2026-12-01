// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Text or a link shared into Recpy from another app (Android ACTION_SEND text/plain), over the local
 * module `modules/recpy-share-in` (the intent filter is in app.json). A shared text that is a link arrives as
 * `{ url }`, anything else as `{ text }`. This is the only importer of the module (native-import guard); web has a
 * no-op in sharedText.web.ts.
 */
import { nativeShareIn, type SharedIntent } from '../../../modules/recpy-share-in'
import { sharedToItem, type SharedItem } from './sharedTextCore'

export type { SharedItem }

export interface SharedTextApi {
  /** What launched the app, if anything. Resolves once; null when the app was opened normally. */
  initial(): Promise<SharedItem | null>
  /** Shares that arrive while the app is open. Returns the unsubscribe function. */
  onShared(cb: (item: SharedItem) => void): () => void
  /** The system share sheet for a text without Recpy among its targets (Android). False when there is none to show. */
  shareWithoutSelf(message: string, title: string): boolean
}

export { sharedToItem }

export const SharedText: SharedTextApi = {
  shareWithoutSelf: (message, title) => nativeShareIn?.shareTextWithoutSelf(message, title) ?? false,
  initial: async () => {
    const p: SharedIntent | null = nativeShareIn?.takePending() ?? null
    return p ? sharedToItem(p) : null
  },
  onShared: (cb) => {
    const native = nativeShareIn
    if (!native) return () => {}
    const sub = native.addListener('onShared', () => {
      const p = native.takePending()
      const item = p ? sharedToItem(p) : null
      if (item) cb(item)
    })
    return () => sub.remove()
  },
}
