// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { PANCAKES, setup } from '../../../data/__tests__/helpers'
import { applyPhotoChange, attachOwnPhoto, commitOwnPhoto, undoOwnPhoto } from '../ownPhotoCore'
import { imageFileName } from '../images'
import type { Files, PickedPhoto } from '../types'

const DIR = 'file:///data/user/0/eu.gooseapps.flock.recpy/files/images/'

function fakeFiles(picked: PickedPhoto | null = { uri: 'file:///cache/ImagePicker/x.jpg', mimeType: 'image/jpeg' }) {
  const removed: string[] = []
  const saved: Array<{ id: string; photo: PickedPhoto }> = []
  const files: Files = {
    saveImage: async () => null,
    readPicked: async () => null,
    shareExport: async () => {},
    removeImage: async (u) => void removed.push(u),
    clearImages: async () => {},
    pickPhoto: async () => picked,
    saveOwnPhoto: async (id, photo) => {
      saved.push({ id, photo })
      const ext = photo.mimeType === 'image/png' ? 'png' : 'jpg'
      return `${DIR}${imageFileName(id, ext, true)}`
    },
  }
  return { files, removed, saved }
}

describe('ownPhoto', () => {
  it('names the file <id>-own.<ext> and sets recipe.imageUrl', async () => {
    const { repos } = await setup()
    const rec = await repos.recipes.create(PANCAKES)
    const { files, saved } = fakeFiles()
    const photo = await attachOwnPhoto(repos, rec.id, files)
    expect(photo).toEqual({ recipeId: rec.id, uri: `${DIR}${rec.id}-own.jpg`, previousUri: null })
    expect(saved[0].id).toBe(rec.id)
    expect((await repos.recipes.get(rec.id))!.imageUrl).toBe(photo!.uri)
  })
  it('a cancelled picker changes nothing', async () => {
    const { repos } = await setup()
    const rec = await repos.recipes.create(PANCAKES)
    expect(await attachOwnPhoto(repos, rec.id, fakeFiles(null).files)).toBeNull()
    expect((await repos.recipes.get(rec.id))!.imageUrl ?? null).toBeNull()
  })
  it('a missing recipe or a failed copy gives null', async () => {
    const { repos } = await setup()
    expect(await attachOwnPhoto(repos, 'nope', fakeFiles().files)).toBeNull()
    const rec = await repos.recipes.create(PANCAKES)
    const f = fakeFiles()
    f.files.saveOwnPhoto = async () => null
    expect(await attachOwnPhoto(repos, rec.id, f.files)).toBeNull()
    expect((await repos.recipes.get(rec.id))!.imageUrl ?? null).toBeNull()
  })
  it('the previous picture file is deleted only after the Undo window (commit)', async () => {
    const { repos } = await setup()
    const rec = await repos.recipes.create({ ...PANCAKES, imageUrl: `${DIR}${rec0}.jpg` })
    const f = fakeFiles()
    const photo = (await attachOwnPhoto(repos, rec.id, f.files))!
    expect(photo.previousUri).toBe(`${DIR}${rec0}.jpg`)
    expect(f.removed).toEqual([])
    await commitOwnPhoto(photo, f.files)
    expect(f.removed).toEqual([`${DIR}${rec0}.jpg`])
  })
  it('Undo restores the previous picture and drops the new file', async () => {
    const { repos } = await setup()
    const rec = await repos.recipes.create({ ...PANCAKES, imageUrl: `${DIR}${rec0}.jpg` })
    const f = fakeFiles()
    const photo = (await attachOwnPhoto(repos, rec.id, f.files))!
    await undoOwnPhoto(repos, photo, f.files)
    expect((await repos.recipes.get(rec.id))!.imageUrl).toBe(`${DIR}${rec0}.jpg`)
    expect(f.removed).toEqual([photo.uri])
  })
  it('Undo on a recipe that had no picture leaves it with none', async () => {
    const { repos } = await setup()
    const rec = await repos.recipes.create(PANCAKES)
    const f = fakeFiles()
    const photo = (await attachOwnPhoto(repos, rec.id, f.files))!
    await undoOwnPhoto(repos, photo, f.files)
    expect((await repos.recipes.get(rec.id))!.imageUrl || null).toBeNull()
  })
  it('never deletes a previous picture that is not one of ours', async () => {
    const { repos } = await setup()
    const rec = await repos.recipes.create({ ...PANCAKES, imageUrl: 'https://x.example/a.jpg' })
    const f = fakeFiles()
    const photo = (await attachOwnPhoto(repos, rec.id, f.files))!
    await commitOwnPhoto(photo, f.files)
    expect(f.removed).toEqual([])
  })
  it('replacing an own photo of the same type keeps the file and deletes nothing', async () => {
    const { repos } = await setup()
    const rec = await repos.recipes.create(PANCAKES)
    const f = fakeFiles()
    const first = (await attachOwnPhoto(repos, rec.id, f.files))!
    const second = (await attachOwnPhoto(repos, rec.id, f.files))!
    expect(second.previousUri).toBe(first.uri)
    await commitOwnPhoto(second, f.files)
    expect(f.removed).toEqual([])
  })
})

const rec0 = 'rc_old'

describe('applyPhotoChange', () => {
  it('sets a picked photo and drops the imported file it replaces', async () => {
    const { repos } = await setup()
    const rec = await repos.recipes.create(PANCAKES)
    const old = `${DIR}${rec.id}.jpg`
    await repos.recipes.update(rec.id, { imageUrl: old })
    const { files, removed } = fakeFiles()
    await applyPhotoChange(repos, rec.id, { kind: 'set', photo: { uri: 'file:///cache/x.jpg', mimeType: 'image/jpeg' } }, files)
    expect((await repos.recipes.get(rec.id))!.imageUrl).toBe(`${DIR}${rec.id}-own.jpg`)
    expect(removed).toEqual([old])
  })

  it('removes the picture, and keep changes nothing', async () => {
    const { repos } = await setup()
    const rec = await repos.recipes.create(PANCAKES)
    const own = `${DIR}${rec.id}-own.jpg`
    await repos.recipes.update(rec.id, { imageUrl: own })
    const { files, removed } = fakeFiles()
    await applyPhotoChange(repos, rec.id, { kind: 'keep' }, files)
    expect((await repos.recipes.get(rec.id))!.imageUrl).toBe(own)
    await applyPhotoChange(repos, rec.id, { kind: 'remove' }, files)
    expect((await repos.recipes.get(rec.id))!.imageUrl).toBeFalsy()
    expect(removed).toEqual([own])
  })
})
