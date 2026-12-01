// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** The Files seam: bytes, pictures and the system pickers. */

/** A picture chosen in the system photo picker. */
export interface PickedPhoto {
  uri: string
  mimeType?: string | null
  width?: number
  height?: number
}

/** Where a recipe picture comes from. */
export type ImageSource = { url: string } | { base64: string }

export interface Files {
  /**
   * Store a recipe picture as `<documents>/images/<recipeId>.<ext>` and return its file URI.
   * Any failure (offline, not an image, over 3 MB) resolves null: a recipe without a picture is fine.
   */
  saveImage(recipeId: string, source: ImageSource): Promise<string | null>
  /** The system document picker. Resolves null when cancelled. `accept` are MIME types or extensions. */
  readPicked(accept?: readonly string[]): Promise<{ name: string; bytes: Uint8Array } | null>
  /** Hand a file to the share sheet (or a download on web). */
  shareExport(name: string, bytes: Uint8Array, mimeType?: string): Promise<void>
  /** Delete one stored picture by its file URI. Missing files are fine. */
  removeImage(uri: string): Promise<void>
  /** Delete the whole images folder ("Delete everything"). */
  clearImages(): Promise<void>
  /** The system photo picker (no permission). Resolves null when cancelled. */
  pickPhoto(): Promise<PickedPhoto | null>
  /** Copy a picked photo to `<documents>/images/<recipeId>-own.<ext>` and return its file URI. Resolves null on failure. */
  saveOwnPhoto(recipeId: string, photo: PickedPhoto): Promise<string | null>
  /**
   * Optional (so a fake `Files` that lacks it still type-checks): a stored picture as base64, for the
   * Paprika export. Null for a missing file or a URI that is not one of ours.
   */
  readImageBase64?(uri: string): Promise<string | null>
}
