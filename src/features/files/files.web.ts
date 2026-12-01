// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Web: a file input and a download; pictures stay data URLs. No native module is imported here. */
import { base64ToBytes, bytesToBase64, extFromMime, sniffImage } from './images'
import type { Files, ImageSource, PickedPhoto } from './types'

/** The slice of the browser the web seam uses, typed here so the app's RN tsconfig does not need the DOM lib. */
interface WebDoc {
  createElement(tag: string): {
    type: string
    accept: string
    href: string
    download: string
    files?: ArrayLike<{ name: string; type: string; arrayBuffer(): Promise<ArrayBuffer> }>
    onchange: (() => void) | null
    oncancel: (() => void) | null
    click(): void
  }
}
const doc = (): WebDoc | undefined => (globalThis as { document?: WebDoc }).document

function chooseFile(accept: string): Promise<{ name: string; type: string; bytes: Uint8Array } | null> {
  const d = doc()
  if (!d) return Promise.resolve(null)
  return new Promise((resolve) => {
    const input = d.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = async () => {
      const f = input.files?.[0]
      resolve(f ? { name: f.name, type: f.type, bytes: new Uint8Array(await f.arrayBuffer()) } : null)
    }
    input.oncancel = () => resolve(null)
    input.click()
  })
}

const dataUrl = (mime: string, bytes: Uint8Array): string => `data:${mime};base64,${bytesToBase64(bytes)}`

export const files: Files = {
  async saveImage(_recipeId: string, source: ImageSource): Promise<string | null> {
    if (!('base64' in source)) return null // a remote address cannot be read from a web page (CORS)
    const bytes = base64ToBytes(source.base64)
    const ext = sniffImage(bytes)
    return ext ? dataUrl(`image/${ext === 'jpg' ? 'jpeg' : ext}`, bytes) : null
  },
  async readPicked(accept?: readonly string[]) {
    const f = await chooseFile(accept && accept.length ? accept.join(',') : '*/*')
    return f ? { name: f.name, bytes: f.bytes } : null
  },
  async shareExport(name: string, bytes: Uint8Array, mimeType = 'application/octet-stream'): Promise<void> {
    const g = globalThis as unknown as { Blob?: new (parts: unknown[], o: { type: string }) => unknown; URL?: { createObjectURL(b: unknown): string } }
    const d = doc()
    if (!d || !g.Blob || !g.URL) return
    const a = d.createElement('a')
    a.href = g.URL.createObjectURL(new g.Blob([bytes], { type: mimeType }))
    a.download = name
    a.click()
  },
  async removeImage(): Promise<void> {},
  async clearImages(): Promise<void> {},
  async pickPhoto(): Promise<PickedPhoto | null> {
    const f = await chooseFile('image/*')
    if (!f) return null
    return { uri: dataUrl(extFromMime(f.type) ? f.type : 'image/jpeg', f.bytes), mimeType: f.type || null }
  },
  async saveOwnPhoto(_recipeId: string, photo: PickedPhoto): Promise<string | null> {
    return photo.uri.startsWith('data:image/') ? photo.uri : null
  },
  async readImageBase64(uri: string): Promise<string | null> {
    return uri.startsWith('data:image/') ? uri.slice(uri.indexOf(',') + 1) : null
  },
}

export type { Files, ImageSource, PickedPhoto } from './types'
