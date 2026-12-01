// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { sharedToItem } from '../sharedTextCore'

describe('sharedToItem', () => {
  it('a link is { url }, whatever else the share carries', () => {
    expect(sharedToItem({ text: 'https://a.example/curry' })).toEqual({ url: 'https://a.example/curry' })
    expect(sharedToItem({ text: 'Chicken curry\nhttps://a.example/curry', subject: 'Chicken curry' })).toEqual({ url: 'https://a.example/curry' })
  })
  it('a caption is { text }', () => {
    const caption = 'crispy gnocchi, burrata\n500g gnocchi, 250g cherry tomatoes\npan fry the gnocchi until golden #easydinner'
    expect(sharedToItem({ text: caption })).toEqual({ text: caption })
  })
  it('a caption that has a link inside stays text (Add keeps the link as the source)', () => {
    const t = `${'A caption that tells the whole recipe in words and keeps going for a long while. '.repeat(2)}\nhttps://www.instagram.com/reel/abc/`
    expect(sharedToItem({ text: t })).toEqual({ text: t })
  })
  it('an empty text falls back to the subject, nothing at all is null', () => {
    expect(sharedToItem({ text: '  ', subject: 'Lemon pasta' })).toEqual({ text: 'Lemon pasta' })
    expect(sharedToItem({ text: '', subject: null })).toBeNull()
  })
})
