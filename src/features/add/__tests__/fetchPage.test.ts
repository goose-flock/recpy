// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { describe, expect, it } from 'vitest'
import { createPageFetcher } from '../fetchPage'

type Init = { signal?: AbortSignal; headers?: Record<string, string> }

function fakeFetch(res: { status?: number; type?: string; body?: string; url?: string; length?: string }) {
  const calls: Array<{ url: string; init?: Init }> = []
  const fn = async (url: string, init?: Init) => {
    calls.push({ url, init })
    const status = res.status ?? 200
    return {
      ok: status >= 200 && status < 300,
      status,
      url: res.url ?? url,
      headers: { get: (n: string) => (n === 'content-type' ? (res.type ?? 'text/html; charset=utf-8') : n === 'content-length' ? (res.length ?? null) : null) },
      text: async () => res.body ?? '<html></html>',
    }
  }
  return { fn, calls }
}

describe('createPageFetcher', () => {
  it('returns the html of a 200', async () => {
    const { fn, calls } = fakeFetch({ body: '<html>hi</html>' })
    const r = await createPageFetcher(fn).fetch('https://a.example/r')
    expect(r).toEqual({ html: '<html>hi</html>', finalUrl: 'https://a.example/r' })
    expect(calls[0].init?.headers?.['user-agent']).toMatch(/Chrome\/.*Mobile.* Recpy\/2$/)
  })
  it('keeps the final url after a redirect', async () => {
    const { fn } = fakeFetch({ url: 'https://a.example/final' })
    expect(await createPageFetcher(fn).fetch('https://a.example/short')).toMatchObject({ finalUrl: 'https://a.example/final' })
  })
  it('401, 403 and 429 are blocked', async () => {
    for (const status of [401, 403, 429]) {
      expect(await createPageFetcher(fakeFetch({ status }).fn).fetch('https://a.example/r')).toEqual({ error: 'blocked', status })
    }
  })
  it('404 and 500 are http errors', async () => {
    expect(await createPageFetcher(fakeFetch({ status: 404 }).fn).fetch('https://a.example/r')).toEqual({ error: 'http', status: 404 })
    expect(await createPageFetcher(fakeFetch({ status: 500 }).fn).fetch('https://a.example/r')).toEqual({ error: 'http', status: 500 })
  })
  it('a 200 challenge page is blocked', async () => {
    const r = await createPageFetcher(fakeFetch({ body: '<html><head><title>Just a moment...</title></head></html>' }).fn).fetch('https://a.example/r')
    expect(r).toEqual({ error: 'blocked', status: 200 })
  })
  it('a page that has recipe data is never taken for a challenge', async () => {
    const body = '<html><head><title>Attention Required</title><script type="application/ld+json">{}</script></head></html>'
    expect(await createPageFetcher(fakeFetch({ body }).fn).fetch('https://a.example/r')).toMatchObject({ html: body })
  })
  it('non-html is refused', async () => {
    expect(await createPageFetcher(fakeFetch({ type: 'application/pdf' }).fn).fetch('https://a.example/r')).toEqual({ error: 'not-html', status: 200 })
    expect(await createPageFetcher(fakeFetch({ type: 'image/png' }).fn).fetch('https://a.example/r')).toMatchObject({ error: 'not-html' })
  })
  it('over the cap is too large, by header and by body', async () => {
    expect(await createPageFetcher(fakeFetch({ length: '999999999' }).fn).fetch('https://a.example/r')).toEqual({ error: 'too-large' })
    expect(await createPageFetcher(fakeFetch({ body: 'x'.repeat(100) }).fn, { maxBytes: 50 }).fetch('https://a.example/r')).toEqual({ error: 'too-large' })
  })
  it('a slow server times out', async () => {
    const slow = (_url: string, init?: Init) =>
      new Promise<never>((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))))
    expect(await createPageFetcher(slow as never, { timeoutMs: 20 }).fetch('https://a.example/r')).toEqual({ error: 'timeout' })
  })
  it('a network error is offline', async () => {
    const boom = async () => {
      throw new TypeError('Network request failed')
    }
    expect(await createPageFetcher(boom as never).fetch('https://a.example/r')).toEqual({ error: 'offline' })
  })
  it('cancelling stops the read', async () => {
    const slow = (_url: string, init?: Init) =>
      new Promise<never>((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))))
    const ctrl = new AbortController()
    const p = createPageFetcher(slow as never).fetch('https://a.example/r', { signal: ctrl.signal })
    ctrl.abort()
    expect(await p).toEqual({ error: 'offline' })
  })
})
