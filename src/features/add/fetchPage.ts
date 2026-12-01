// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * The page-fetching seam. Add reads a link through this and nothing else touches the network
 * (images aside, see features/files). RN fetch, 15 s timeout, 5 MB cap, redirects followed, text/html only, a
 * Chrome-style mobile user agent plus " Recpy/2". `createPageFetcher` takes an injectable fetch so tests run headless.
 */
import type { PageFetcher, PageResult } from './pageTypes'

export type { FetchError, PageFetcher, PageResult } from './pageTypes'

export const PAGE_TIMEOUT_MS = 15_000
export const PAGE_MAX_BYTES = 5 * 1024 * 1024
export const USER_AGENT =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 Recpy/2'

type FetchLike = (url: string, init?: { headers?: Record<string, string>; redirect?: 'follow'; signal?: AbortSignal }) => Promise<{
  ok: boolean
  status: number
  url: string
  headers: { get(name: string): string | null }
  text(): Promise<string>
}>

/** A 200 that is really a bot check or a consent wall: the page says so in its first screenful. */
const CHALLENGE_RE = /<title>\s*(?:just a moment|attention required|access denied|are you a robot|robot check|verify you are human|pardon our interruption)|cf-browser-verification|id="challenge-form"|\/cdn-cgi\/challenge-platform|_Incapsula_Resource|px-captcha/i

export function createPageFetcher(fetchImpl?: FetchLike, opts: { timeoutMs?: number; maxBytes?: number } = {}): PageFetcher {
  const timeoutMs = opts.timeoutMs ?? PAGE_TIMEOUT_MS
  const maxBytes = opts.maxBytes ?? PAGE_MAX_BYTES
  return {
    async fetch(url, o = {}): Promise<PageResult> {
      const doFetch = fetchImpl ?? (globalThis.fetch as unknown as FetchLike | undefined)
      if (!doFetch) return { error: 'web' }
      const ctrl = new AbortController()
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        ctrl.abort()
      }, timeoutMs)
      const onAbort = () => ctrl.abort()
      o.signal?.addEventListener('abort', onAbort)
      try {
        if (o.signal?.aborted) ctrl.abort()
        const res = await doFetch(url, {
          headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', 'accept-language': 'en' },
          redirect: 'follow',
          signal: ctrl.signal,
        })
        if (res.status === 401 || res.status === 403 || res.status === 429) return { error: 'blocked', status: res.status }
        if (!res.ok) return { error: 'http', status: res.status }
        const type = (res.headers.get('content-type') ?? '').toLowerCase()
        if (!/(?:text\/html|application\/xhtml\+xml)/.test(type)) return { error: 'not-html', status: res.status }
        const declared = Number(res.headers.get('content-length') ?? '')
        if (Number.isFinite(declared) && declared > maxBytes) return { error: 'too-large' }
        const html = await res.text()
        if (html.length > maxBytes) return { error: 'too-large' }
        if (CHALLENGE_RE.test(html.slice(0, 6000)) && !/application\/ld\+json/i.test(html)) return { error: 'blocked', status: res.status }
        return { html, finalUrl: res.url || url }
      } catch {
        if (timedOut) return { error: 'timeout' }
        return { error: 'offline' }
      } finally {
        clearTimeout(timer)
        o.signal?.removeEventListener('abort', onAbort)
      }
    },
  }
}

export const pageFetcher: PageFetcher = createPageFetcher()
