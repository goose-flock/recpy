// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The Finish photo calls bound to the real file store. The logic, and its tests, live in
 * `ownPhotoCore.ts`, which takes its `Files` by injection and so loads without the native modules.
 */
import type { Repos } from '../../data/repo'
import { files } from './files'
import { applyPhotoChange, attachOwnPhoto as attach, commitOwnPhoto as commit, undoOwnPhoto as undo, type OwnPhoto, type PhotoChange } from './ownPhotoCore'
import type { PickedPhoto } from './types'

export type { OwnPhoto, PhotoChange, PickedPhoto }

export const attachOwnPhoto = (repos: Repos, recipeId: string): Promise<OwnPhoto | null> => attach(repos, recipeId, files)
export const undoOwnPhoto = (repos: Repos, photo: OwnPhoto): Promise<void> => undo(repos, photo, files)
export const commitOwnPhoto = (photo: OwnPhoto): Promise<void> => commit(photo, files)

export const pickPhoto = (): Promise<PickedPhoto | null> => files.pickPhoto()
export const applyPhoto = (repos: Repos, recipeId: string, change: PhotoChange): Promise<void> => applyPhotoChange(repos, recipeId, change, files)
