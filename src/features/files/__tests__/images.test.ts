// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { downloadImage, extFromMime, extFromName, imageFileName, isStoredImage, pictureUri, sniffImage, base64ToBytes, bytesToBase64, MAX_IMAGE_BYTES } from '../images'

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46])
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])
const WEBP = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50])

describe('image helpers', () => {
  it('sniffs the type from the first bytes', () => {
    expect(sniffImage(JPEG)).toBe('jpg')
    expect(sniffImage(PNG)).toBe('png')
    expect(sniffImage(WEBP)).toBe('webp')
    expect(sniffImage(new TextEncoder().encode('<html>'))).toBeNull()
    expect(sniffImage(new Uint8Array())).toBeNull()
  })
  it('maps mime types and file names to an extension', () => {
    expect(extFromMime('image/jpeg')).toBe('jpg')
    expect(extFromMime('IMAGE/PNG; charset=binary')).toBe('png')
    expect(extFromMime('text/html')).toBeNull()
    expect(extFromName('https://x.example/a/b.JPEG?w=600')).toBe('jpg')
    expect(extFromName('photo.webp')).toBe('webp')
    expect(extFromName('https://x.example/a')).toBeNull()
  })
  it('names a picture <id>.<ext> and an own photo <id>-own.<ext>', () => {
    expect(imageFileName('rc_123', 'jpg')).toBe('rc_123.jpg')
    expect(imageFileName('rc_123', 'png', true)).toBe('rc_123-own.png')
    expect(imageFileName('rc:paprika:A/B', 'jpg')).toBe('rc_paprika_A_B.jpg')
  })
  it('knows which files are ours', () => {
    expect(isStoredImage('file:///data/user/0/eu.gooseapps.flock.recpy/files/images/rc1.jpg')).toBe(true)
    expect(isStoredImage('file:///data/user/0/x/cache/ImagePicker/abc.jpg')).toBe(false)
    expect(isStoredImage('https://x.example/images/a.jpg')).toBe(false)
    expect(isStoredImage(null)).toBe(false)
  })
  it('never draws a remote address', () => {
    expect(pictureUri('https://x.example/a.jpg')).toBeNull()
    expect(pictureUri('')).toBeNull()
    expect(pictureUri(null)).toBeNull()
    expect(pictureUri('file:///x/images/a.jpg')).toBe('file:///x/images/a.jpg')
    expect(pictureUri('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA')
  })
  it('round-trips base64', () => {
    const bytes = Uint8Array.from({ length: 300 }, (_, i) => (i * 7) % 256)
    expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(Array.from(bytes))
    expect(bytesToBase64(new TextEncoder().encode('Man'))).toBe('TWFu')
    expect(bytesToBase64(new TextEncoder().encode('Ma'))).toBe('TWE=')
    expect(new TextDecoder().decode(base64ToBytes('data:text/plain;base64,TWFu'))).toBe('Man')
    expect(new TextDecoder().decode(base64ToBytes('TWE'))).toBe('Ma')
  })
})

type Res = { ok?: boolean; type?: string | null; length?: string | null; body?: Uint8Array }
const fake = (r: Res) => async () => ({
  ok: r.ok ?? true,
  headers: { get: (n: string) => (n === 'content-type' ? (r.type === undefined ? 'image/jpeg' : r.type) : n === 'content-length' ? (r.length ?? null) : null) },
  arrayBuffer: async () => (r.body ?? JPEG).slice().buffer as ArrayBuffer,
})

describe('downloadImage', () => {
  it('returns the bytes and type of a picture', async () => {
    const r = await downloadImage('https://x.example/a.jpg', fake({}))
    expect(r?.ext).toBe('jpg')
    expect(r?.bytes.length).toBe(JPEG.length)
  })
  it('takes the type from the bytes, not the address', async () => {
    expect((await downloadImage('https://x.example/a.jpg', fake({ body: PNG })))?.ext).toBe('png')
  })
  it('refuses html, errors, non-images and too big files', async () => {
    expect(await downloadImage('https://x.example/a', fake({ type: 'text/html' }))).toBeNull()
    expect(await downloadImage('https://x.example/a', fake({ ok: false }))).toBeNull()
    expect(await downloadImage('https://x.example/a', fake({ body: new TextEncoder().encode('<html>') }))).toBeNull()
    expect(await downloadImage('https://x.example/a', fake({ length: String(MAX_IMAGE_BYTES + 1) }))).toBeNull()
    expect(await downloadImage('https://x.example/a', fake({ body: new Uint8Array(MAX_IMAGE_BYTES + 1) }), { maxBytes: MAX_IMAGE_BYTES })).toBeNull()
  })
  it('refuses non-http addresses and survives a network error', async () => {
    expect(await downloadImage('file:///etc/passwd', fake({}))).toBeNull()
    expect(await downloadImage('data:image/png;base64,AAAA', fake({}))).toBeNull()
    expect(await downloadImage('https://x.example/a', (async () => { throw new Error('offline') }) as never)).toBeNull()
  })
  it('gives up after the timeout', async () => {
    const hang = (_u: string, init?: { signal?: AbortSignal }) => new Promise<never>((_r, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('abort'))))
    expect(await downloadImage('https://x.example/a', hang as never, { timeoutMs: 20 })).toBeNull()
  })
})
