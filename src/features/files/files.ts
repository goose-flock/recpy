// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * Files on the phone: expo-file-system, expo-document-picker, expo-sharing, expo-image-picker.
 * Every native import for files lives in src/features/files/ (see the native-import guard test).
 * Pictures are `<documents>/images/<recipeId>.<ext>` and `<recipeId>-own.<ext>`; none of this touches the network
 * except the picture download in `downloadImage`.
 */
import * as DocumentPicker from 'expo-document-picker'
import { Directory, File, Paths } from 'expo-file-system'
import * as ImagePicker from 'expo-image-picker'
import * as Sharing from 'expo-sharing'
import { base64ToBytes, downloadImage, extFromMime, extFromName, IMAGES_FOLDER, imageFileName, isStoredImage, MAX_IMAGE_BYTES, sniffImage, type ImageExt } from './images'
import type { Files, ImageSource, PickedPhoto } from './types'

const EXTS: readonly ImageExt[] = ['jpg', 'png', 'webp', 'gif']

function imagesDir(): Directory {
  const dir = new Directory(Paths.document, IMAGES_FOLDER)
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true })
  return dir
}

function writeBytes(file: File, bytes: Uint8Array): void {
  if (file.exists) file.delete()
  file.create({ intermediates: true })
  file.write(bytes)
}

/** Remove every stored variant of one picture name, so a new extension does not leave the old file behind. */
function removeVariants(dir: Directory, recipeId: string, own: boolean): void {
  for (const e of EXTS) {
    const f = new File(dir, imageFileName(recipeId, e, own))
    if (f.exists) f.delete()
  }
}

export const files: Files = {
  async saveImage(recipeId: string, source: ImageSource): Promise<string | null> {
    try {
      let bytes: Uint8Array | null = null
      let ext: ImageExt | null = null
      if ('base64' in source) {
        bytes = base64ToBytes(source.base64)
        ext = sniffImage(bytes)
      } else {
        const got = await downloadImage(source.url)
        bytes = got?.bytes ?? null
        ext = got?.ext ?? null
      }
      if (!bytes || !ext || bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null
      const dir = imagesDir()
      removeVariants(dir, recipeId, false)
      const file = new File(dir, imageFileName(recipeId, ext))
      writeBytes(file, bytes)
      return file.uri
    } catch {
      return null
    }
  },

  async readPicked(accept?: readonly string[]) {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: accept && accept.length ? [...accept] : '*/*', copyToCacheDirectory: true, multiple: false })
      if (res.canceled || !res.assets?.[0]) return null
      const asset = res.assets[0]
      return { name: asset.name, bytes: await new File(asset.uri).bytes() }
    } catch {
      return null
    }
  },

  async shareExport(name: string, bytes: Uint8Array, mimeType = 'application/octet-stream'): Promise<void> {
    const file = new File(Paths.cache, name)
    writeBytes(file, bytes)
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name })
  },

  async removeImage(uri: string): Promise<void> {
    if (!isStoredImage(uri)) return
    try {
      const f = new File(uri)
      if (f.exists) f.delete()
    } catch {
      // already gone
    }
  },

  async clearImages(): Promise<void> {
    try {
      const dir = new Directory(Paths.document, IMAGES_FOLDER)
      if (dir.exists) dir.delete()
    } catch {
      // nothing to clear
    }
  },

  async pickPhoto(): Promise<PickedPhoto | null> {
    try {
      // The Android photo picker: no storage or camera permission needed.
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsMultipleSelection: false })
      if (res.canceled || !res.assets?.[0]) return null
      const a = res.assets[0]
      return { uri: a.uri, mimeType: a.mimeType ?? null, width: a.width, height: a.height }
    } catch {
      return null
    }
  },

  async saveOwnPhoto(recipeId: string, photo: PickedPhoto): Promise<string | null> {
    try {
      const ext = extFromMime(photo.mimeType) ?? extFromName(photo.uri) ?? 'jpg'
      const dir = imagesDir()
      removeVariants(dir, recipeId, true)
      const dest = new File(dir, imageFileName(recipeId, ext, true))
      new File(photo.uri).copy(dest)
      return dest.uri
    } catch {
      return null
    }
  },

  async readImageBase64(uri: string): Promise<string | null> {
    if (!isStoredImage(uri)) return null
    try {
      const f = new File(uri)
      return f.exists ? await f.base64() : null
    } catch {
      return null
    }
  },
}

export type { Files, ImageSource, PickedPhoto } from './types'
