// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Minimal zip reader: enough for .paprikarecipes (stored or deflated entries, no
 * encryption, no zip64). The inflater is injected: the Expo app passes fflate, tests
 * and Node use node:zlib, browsers use DecompressionStream.
 */

export interface Codec {
  inflateRaw(data: Uint8Array): Promise<Uint8Array>
  gunzip(data: Uint8Array): Promise<Uint8Array>
}

export interface ZipEntry {
  name: string
  method: number
  compressedSize: number
  size: number
  offset: number
}

const u16 = (b: Uint8Array, o: number): number => b[o] | (b[o + 1] << 8)
const u32 = (b: Uint8Array, o: number): number => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0

export function listZip(bytes: Uint8Array): ZipEntry[] {
  // End of central directory record: last 22 bytes + up to 64 KB of comment
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (u32(bytes, i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('not a zip file (no end-of-directory record)')
  const count = u16(bytes, eocd + 10)
  let p = u32(bytes, eocd + 16)
  const entries: ZipEntry[] = []
  for (let n = 0; n < count; n++) {
    if (p + 46 > bytes.length || u32(bytes, p) !== 0x02014b50) throw new Error('zip central directory is damaged')
    const method = u16(bytes, p + 10)
    const compressedSize = u32(bytes, p + 20)
    const size = u32(bytes, p + 24)
    const nameLen = u16(bytes, p + 28)
    const extraLen = u16(bytes, p + 30)
    const commentLen = u16(bytes, p + 32)
    const offset = u32(bytes, p + 42)
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen))
    if (compressedSize === 0xffffffff || size === 0xffffffff || offset === 0xffffffff) throw new Error('zip64 archives are not supported')
    entries.push({ name, method, compressedSize, size, offset })
    p += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

export async function readZipEntry(bytes: Uint8Array, e: ZipEntry, codec: Codec): Promise<Uint8Array> {
  const o = e.offset
  if (o + 30 > bytes.length || u32(bytes, o) !== 0x04034b50) throw new Error(`zip entry ${e.name} is damaged`)
  const start = o + 30 + u16(bytes, o + 26) + u16(bytes, o + 28)
  const raw = bytes.subarray(start, start + e.compressedSize)
  if (e.method === 0) return raw
  if (e.method === 8) return codec.inflateRaw(raw)
  throw new Error(`zip entry ${e.name} uses unsupported compression method ${e.method}`)
}

/** node:zlib when available, else DecompressionStream. Throws a clear error otherwise. */
export function defaultCodec(): Codec {
  const nodeZlib = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }).process?.getBuiltinModule?.('node:zlib') as
    | { inflateRawSync(b: Uint8Array): Uint8Array; gunzipSync(b: Uint8Array): Uint8Array }
    | undefined
  if (nodeZlib) {
    return {
      inflateRaw: async (d) => new Uint8Array(nodeZlib.inflateRawSync(d)),
      gunzip: async (d) => new Uint8Array(nodeZlib.gunzipSync(d)),
    }
  }
  const DS = (globalThis as { DecompressionStream?: new (f: string) => { readable: ReadableStream; writable: WritableStream } }).DecompressionStream
  if (DS) {
    const run = async (format: string, d: Uint8Array): Promise<Uint8Array> => {
      const ds = new DS(format)
      const w = ds.writable.getWriter()
      void w.write(d as unknown as BufferSource as never)
      void w.close()
      return new Uint8Array(await new Response(ds.readable as never).arrayBuffer())
    }
    return { inflateRaw: (d) => run('deflate-raw', d), gunzip: (d) => run('gzip', d) }
  }
  throw new Error('no decompression available: pass a Codec (fflate) to importPaprika')
}
