// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { deflateRawSync, gzipSync } from 'node:zlib'

function crc32(buf: Uint8Array): number {
  let c = ~0
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}

const le16 = (n: number) => Buffer.from([n & 255, (n >> 8) & 255])
const le32 = (n: number) => Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255])

/** Build a zip in memory (method 8 deflate, or 0 stored). */
export function makeZip(files: Array<{ name: string; data: Uint8Array; method?: 0 | 8 }>): Uint8Array {
  const parts: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const f of files) {
    const method = f.method ?? 8
    const raw = Buffer.from(f.data)
    const body = method === 8 ? deflateRawSync(raw) : raw
    const name = Buffer.from(f.name)
    const local = Buffer.concat([le32(0x04034b50), le16(20), le16(0), le16(method), le16(0), le16(0), le32(crc32(raw)), le32(body.length), le32(raw.length), le16(name.length), le16(0), name, body])
    central.push(Buffer.concat([le32(0x02014b50), le16(20), le16(20), le16(0), le16(method), le16(0), le16(0), le32(crc32(raw)), le32(body.length), le32(raw.length), le16(name.length), le16(0), le16(0), le16(0), le16(0), le32(0), le32(offset), name]))
    parts.push(local)
    offset += local.length
  }
  const cd = Buffer.concat(central)
  const eocd = Buffer.concat([le32(0x06054b50), le16(0), le16(0), le16(files.length), le16(files.length), le32(cd.length), le32(offset), le16(0)])
  return new Uint8Array(Buffer.concat([...parts, cd, eocd]))
}

export const paprikaEntry = (json: object): Uint8Array => new Uint8Array(gzipSync(Buffer.from(JSON.stringify(json))))
