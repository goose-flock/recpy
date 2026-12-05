// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The user's own Finish photo becomes the recipe's picture. The Finish screen calls
 * these and nothing else for photos:
 *
 *   const photo = await attachOwnPhoto(repos, recipeId)   // opens the picker; null when cancelled or failed
 *   undoOwnPhoto(repos, photo)                            // inside the 5 s Undo window: restores the previous picture
 *   commitOwnPhoto(photo)                                 // when the window closes: deletes the previous picture file
 *
 * The file is `<recipeId>-own.<ext>`. When the recipe already had an own photo of the same type, the new one replaces
 * the file in place, so Undo has nothing older to bring back and only keeps the address.
 */
import type { Repos } from '../../data/repo'
import { isStoredImage } from './images'
import type { Files, PickedPhoto } from './types'

export interface OwnPhoto {
  recipeId: string
  /** The new picture's file URI (also now `recipe.imageUrl`). */
  uri: string
  /** What `recipe.imageUrl` was before, to restore on Undo and to delete on commit when it is a file of ours. */
  previousUri: string | null
}

/** `recipe.imageUrl` has no "clear" in the repository (null means "leave it"), so an empty string is how a picture is removed. */
const NO_PICTURE = ''

export async function attachOwnPhoto(repos: Repos, recipeId: string, files: Files): Promise<OwnPhoto | null> {
  const recipe = await repos.recipes.get(recipeId)
  if (!recipe) return null
  const picked = await files.pickPhoto()
  if (!picked) return null
  const uri = await files.saveOwnPhoto(recipeId, picked)
  if (!uri) return null
  const previousUri = recipe.imageUrl || null
  await repos.recipes.update(recipeId, { imageUrl: uri })
  return { recipeId, uri, previousUri }
}

export async function undoOwnPhoto(repos: Repos, photo: OwnPhoto, files: Files): Promise<void> {
  await repos.recipes.update(photo.recipeId, { imageUrl: photo.previousUri ?? NO_PICTURE })
  // The new file goes unless it is the very file the previous picture lived in.
  if (photo.uri !== photo.previousUri) await files.removeImage(photo.uri)
}

export async function commitOwnPhoto(photo: OwnPhoto, files: Files): Promise<void> {
  if (photo.previousUri && photo.previousUri !== photo.uri && isStoredImage(photo.previousUri)) await files.removeImage(photo.previousUri)
}

/** What Add and Edit's Photo field did: nothing, picked one from the phone, or removed the current one. */
export type PhotoChange = { kind: 'keep' } | { kind: 'remove' } | { kind: 'set'; photo: PickedPhoto }

/** Apply the Photo field to a saved recipe. Never throws: a recipe without a picture is fine. */
export async function applyPhotoChange(repos: Repos, recipeId: string, change: PhotoChange, files: Files): Promise<void> {
  if (change.kind === 'keep') return
  try {
    const recipe = await repos.recipes.get(recipeId)
    if (!recipe) return
    const previous = recipe.imageUrl || null
    let next = NO_PICTURE
    if (change.kind === 'set') {
      const uri = await files.saveOwnPhoto(recipeId, change.photo)
      if (!uri) return
      next = uri
    }
    await repos.recipes.update(recipeId, { imageUrl: next })
    if (previous && previous !== next && isStoredImage(previous)) await files.removeImage(previous)
  } catch {
    // keep the recipe as it was
  }
}
