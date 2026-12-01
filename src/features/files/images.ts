// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Pure helpers for pictures on the phone: which file name a picture gets, how to tell an image from
 * anything else, and a capped download through an injected fetch. No native imports; `files.ts` does the disk part.
 */

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024
export const IMAGE_TIMEOUT_MS = 15_000
export const IMAGES_FOLDER = 'images'

export type ImageExt = 'jpg' | 'png' | 'webp' | 'gif'

/** The image type of some bytes by their first bytes, or null when they are not a picture we keep. */
export function sniffImage(b: Uint8Array): ImageExt | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg'
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png'
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp'
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'gif'
  return null
}

/** `image/jpeg` -> jpg and so on; null for an unknown type. */
export function extFromMime(mime: string | null | undefined): ImageExt | null {
  const m = (mime ?? '').toLowerCase().split(';')[0].trim()
  if (m === 'image/jpeg' || m === 'image/jpg' || m === 'image/pjpeg') return 'jpg'
  if (m === 'image/png') return 'png'
  if (m === 'image/webp') return 'webp'
  if (m === 'image/gif') return 'gif'
  return null
}

/** The extension in a file name or URL path (query ignored), when it is an image type we keep. */
export function extFromName(name: string): ImageExt | null {
  const path = name.split(/[?#]/)[0]
  const m = /\.([a-z0-9]{3,4})$/i.exec(path)
  const e = m?.[1].toLowerCase()
  if (e === 'jpg' || e === 'jpeg') return 'jpg'
  if (e === 'png' || e === 'webp' || e === 'gif') return e
  return null
}

/** `<recipeId>.<ext>` for an imported picture, `<recipeId>-own.<ext>` for the user's own. Ids are made safe for a file name. */
export function imageFileName(recipeId: string, ext: ImageExt, own = false): string {
  return `${recipeId.replace(/[^A-Za-z0-9_-]/g, '_')}${own ? '-own' : ''}.${ext}`
}

/** True for a picture file Recpy stored (a `file:` URI in the images folder), never for a remote or data URL. */
export function isStoredImage(uri: string | null | undefined): boolean {
  return !!uri && /^file:\/\/.*\/images\/[^/]+\.(?:jpg|png|webp|gif)$/i.test(uri)
}

/** The picture to draw: nothing for a missing or empty value, and never a remote address (offline-safe, no tracking pixels). */
export function pictureUri(imageUrl: string | null | undefined): string | null {
  if (!imageUrl) return null
  return /^https?:/i.test(imageUrl) ? null : imageUrl
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const B64_LOOKUP: Record<string, number> = Object.fromEntries([...B64].map((c, i) => [c, i]))

/** Base64 (plain or URL-safe, with or without padding and line breaks) to bytes. Unknown characters are skipped. */
export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/^data:[^,]*,/, '').replace(/-/g, '+').replace(/_/g, '/')
  const out: number[] = []
  let bits = 0
  let acc = 0
  for (const ch of clean) {
    const v = B64_LOOKUP[ch]
    if (v === undefined) continue
    acc = (acc << 6) | v
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out.push((acc >> bits) & 0xff)
    }
  }
  return Uint8Array.from(out)
}

export function bytesToBase64(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    out += B64[a >> 2] + B64[((a & 3) << 4) | ((b ?? 0) >> 4)]
    out += b === undefined ? '=' : B64[((b & 15) << 2) | ((c ?? 0) >> 6)]
    out += c === undefined ? '=' : B64[c & 63]
  }
  return out
}

type FetchLike = (url: string, init?: { signal?: AbortSignal; redirect?: 'follow' }) => Promise<{
  ok: boolean
  headers: { get(name: string): string | null }
  arrayBuffer(): Promise<ArrayBuffer>
}>

/**
 * Download a picture: image/* only, at most `maxBytes` (3 MB), 15 s. Returns the bytes and their type, or null on any
 * failure (offline, a 404, an HTML page, too big): a recipe without a picture is fine.
 */
export async function downloadImage(
  url: string,
  fetchImpl: FetchLike | undefined = globalThis.fetch as unknown as FetchLike | undefined,
  opts: { maxBytes?: number; timeoutMs?: number } = {},
): Promise<{ bytes: Uint8Array; ext: ImageExt } | null> {
  if (!fetchImpl || !/^https?:\/\//i.test(url)) return null
  const maxBytes = opts.maxBytes ?? MAX_IMAGE_BYTES
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? IMAGE_TIMEOUT_MS)
  try {
    const res = await fetchImpl(url, { signal: ctrl.signal, redirect: 'follow' })
    if (!res.ok) return null
    const type = res.headers.get('content-type')
    if (type && !/^image\//i.test(type)) return null
    const declared = Number(res.headers.get('content-length') ?? '')
    if (Number.isFinite(declared) && declared > maxBytes) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.length === 0 || bytes.length > maxBytes) return null
    const ext = sniffImage(bytes)
    return ext ? { bytes, ext } : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
