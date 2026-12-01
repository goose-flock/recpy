// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The Finish photo calls bound to the real file store. The logic, and its tests, live in
 * `ownPhotoCore.ts`, which takes its `Files` by injection and so loads without the native modules.
 */
import type { Repos } from '../../data/repo'
import { files } from './files'
import { attachOwnPhoto as attach, commitOwnPhoto as commit, undoOwnPhoto as undo, type OwnPhoto } from './ownPhotoCore'

export type { OwnPhoto }

export const attachOwnPhoto = (repos: Repos, recipeId: string): Promise<OwnPhoto | null> => attach(repos, recipeId, files)
export const undoOwnPhoto = (repos: Repos, photo: OwnPhoto): Promise<void> => undo(repos, photo, files)
export const commitOwnPhoto = (photo: OwnPhoto): Promise<void> => commit(photo, files)
