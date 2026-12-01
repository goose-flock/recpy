// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { classifyPaste, socialHost } from '../classify'
import { extractUrl, hostOf } from '../extractUrl'

describe('extractUrl', () => {
  it('takes a bare link', () => {
    expect(extractUrl('https://www.kitchen.example/chicken-coconut-curry')).toBe('https://www.kitchen.example/chicken-coconut-curry')
  })
  it('takes the link of "Title\\nhttps://..."', () => {
    expect(extractUrl('Chicken coconut curry\nhttps://kitchen.example/curry')).toBe('https://kitchen.example/curry')
  })
  it('drops trailing punctuation and a closing bracket', () => {
    expect(extractUrl('see https://a.example/r.')).toBe('https://a.example/r')
    expect(extractUrl('(https://a.example/r)')).toBe('https://a.example/r')
    expect(extractUrl('so good: https://a.example/r!')).toBe('https://a.example/r')
    expect(extractUrl('https://en.wikipedia.org/wiki/Curry_(dish)')).toBe('https://en.wikipedia.org/wiki/Curry_(dish)')
  })
  it('the first of several links wins', () => {
    expect(extractUrl('https://a.example/1 and https://b.example/2')).toBe('https://a.example/1')
  })
  it('rejects links that are not http', () => {
    expect(extractUrl('ftp://a.example/file')).toBeNull()
    expect(extractUrl('javascript:alert(1)')).toBeNull()
    expect(extractUrl('file:///etc/passwd')).toBeNull()
    expect(extractUrl('no link here')).toBeNull()
  })
  it('gives a bare www link https', () => {
    expect(extractUrl('www.example.com/recipe')).toBe('https://www.example.com/recipe')
  })
  it('hostOf drops www and lower-cases', () => {
    expect(hostOf('https://WWW.Kitchen.example/x')).toBe('kitchen.example')
  })
})

describe('classifyPaste', () => {
  it('empty and whitespace are empty', () => {
    expect(classifyPaste('')).toEqual({ kind: 'empty' })
    expect(classifyPaste('  \n ')).toEqual({ kind: 'empty' })
  })
  it('a bare link is a link', () => {
    expect(classifyPaste('https://a.example/r')).toEqual({ kind: 'link', url: 'https://a.example/r' })
  })
  it('a link with a short title line (a browser share) is a link', () => {
    expect(classifyPaste('Chicken coconut curry\nhttps://a.example/r')).toEqual({ kind: 'link', url: 'https://a.example/r' })
  })
  it('a link with two short lines around it is still a link, three are not', () => {
    expect(classifyPaste('Look at this\nhttps://a.example/r\nso good').kind).toBe('link')
    expect(classifyPaste('one\ntwo\nhttps://a.example/r\nthree').kind).toBe('caption')
  })
  it('a long line around the link makes it a caption that keeps the link', () => {
    const text = `${'This is the caption of a video that tells the whole recipe in words and goes on and on. '.repeat(2)}\nhttps://a.example/r`
    const c = classifyPaste(text)
    expect(c.kind).toBe('caption')
    expect(c).toMatchObject({ url: 'https://a.example/r' })
  })
  it('text with Ingredients and Method headings is a recipe', () => {
    expect(classifyPaste('Pancakes\nIngredients\n2 eggs\n1 cup flour\nMethod\nMix and fry.').kind).toBe('recipe')
  })
  it('only one heading and a prose caption is a caption', () => {
    expect(classifyPaste('Pancakes\nIngredients\nso good, we had them every Sunday\nMy mum made them').kind).toBe('caption')
  })
  it('only one heading but lines that read as ingredients and a step is a recipe', () => {
    expect(classifyPaste('Pancakes\nIngredients\n2 eggs\n1 cup flour\nMix and fry.').kind).toBe('recipe')
  })
  it('any other text is a caption', () => {
    expect(classifyPaste('crispy gnocchi, burrata\n500g gnocchi\npan fry the gnocchi')).toMatchObject({ kind: 'caption' })
  })
  it('a non-http link is not a link', () => {
    expect(classifyPaste('ftp://a.example/file').kind).toBe('caption')
  })
})

describe('socialHost', () => {
  it('knows each host', () => {
    expect(socialHost('https://www.instagram.com/reel/EXAMPLE0000/')).toBe('instagram')
    expect(socialHost('https://instagr.am/p/abc')).toBe('instagram')
    expect(socialHost('https://www.tiktok.com/@a/video/1')).toBe('tiktok')
    expect(socialHost('https://vm.tiktok.com/ZM123/')).toBe('tiktok')
    expect(socialHost('https://m.facebook.com/reel/123')).toBe('facebook')
    expect(socialHost('https://www.youtube.com/shorts/abc')).toBe('youtube')
    expect(socialHost('https://www.threads.net/@a/post/1')).toBe('threads')
  })
  it('a normal youtube video and other sites are not social', () => {
    expect(socialHost('https://www.youtube.com/watch?v=abc')).toBeNull()
    expect(socialHost('https://kitchen.example/curry')).toBeNull()
    expect(socialHost('https://notinstagram.com/x')).toBeNull()
    expect(socialHost('not a url')).toBeNull()
  })
})
