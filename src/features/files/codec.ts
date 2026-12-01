// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The zip and gzip codec the Expo app passes to the Paprika importer and exporter (fflate; no native module). */
import { gunzipSync, gzipSync, inflateSync, zipSync } from 'fflate'
import type { Codec } from '../../import/zip'
import type { ExportCodec } from '../../import/paprika-export'

export const fflateCodec: Codec = {
  inflateRaw: async (data) => inflateSync(data),
  gunzip: async (data) => gunzipSync(data),
}

export const fflateExportCodec: ExportCodec = {
  gzip: (data) => gzipSync(data, { level: 6, mtime: 0 }),
  zip: (entries) => zipSync(Object.fromEntries(Object.entries(entries).map(([name, bytes]) => [name, [bytes, { level: 0 }]])) as never),
}
