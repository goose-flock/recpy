// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * A small tolerant HTML parser: enough tree to read JSON-LD blocks and microdata
 * from real recipe pages. Not a browser: no error recovery beyond the common cases
 * (void tags, unclosed li / p, raw-text script and style).
 */
import { decodeEntities } from '../lib/text'

export interface HtmlNode {
  type: 'element' | 'text'
  tag: string
  attrs: Record<string, string>
  children: HtmlNode[]
  text: string
  parent: HtmlNode | null
  depth: number
}

/** Deeper nesting than any recipe page is junk; stop nesting so recursion elsewhere stays bounded. */
const MAX_DEPTH = 150
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'])
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title'])
const BLOCK_CLOSES_P = new Set(['div', 'ul', 'ol', 'table', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'article', 'blockquote', 'pre', 'form', 'p', 'header', 'footer', 'nav', 'aside', 'figure'])
const LIST_SCOPE = new Set(['ul', 'ol', 'menu'])

function makeEl(tag: string, attrs: Record<string, string>, parent: HtmlNode | null): HtmlNode {
  return { type: 'element', tag, attrs, children: [], text: '', parent, depth: parent ? parent.depth + 1 : 0 }
}

const ATTR_RE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

function parseAttrs(src: string): Record<string, string> {
  const out: Record<string, string> = {}
  ATTR_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = ATTR_RE.exec(src))) {
    const name = m[1].toLowerCase()
    if (name in out) continue
    out[name] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '')
  }
  return out
}

export function parseHtml(html: string): HtmlNode {
  const root = makeEl('#root', {}, null)
  let cur = root
  let i = 0
  const n = html.length
  const pushText = (t: string) => {
    if (!t) return
    cur.children.push({ type: 'text', tag: '#text', attrs: {}, children: [], text: t, parent: cur, depth: cur.depth + 1 })
  }
  while (i < n) {
    const lt = html.indexOf('<', i)
    if (lt === -1) {
      pushText(html.slice(i))
      break
    }
    if (lt > i) pushText(html.slice(i, lt))
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4)
      i = end === -1 ? n : end + 3
      continue
    }
    if (html[lt + 1] === '!' || html[lt + 1] === '?') {
      const end = html.indexOf('>', lt)
      i = end === -1 ? n : end + 1
      continue
    }
    if (html[lt + 1] === '/') {
      const end = html.indexOf('>', lt)
      const name = html.slice(lt + 2, end === -1 ? n : end).trim().toLowerCase()
      i = end === -1 ? n : end + 1
      // pop to the nearest matching open element, if any
      let p: HtmlNode | null = cur
      while (p && p.tag !== name) p = p.parent
      if (p && p.parent) cur = p.parent
      continue
    }
    const m = /^<([A-Za-z][A-Za-z0-9:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/.exec(html.slice(lt, lt + 8000))
    if (!m) {
      pushText('<')
      i = lt + 1
      continue
    }
    const tag = m[1].toLowerCase()
    const selfClose = m[2].trimEnd().endsWith('/')
    const attrs = parseAttrs(selfClose ? m[2].trimEnd().slice(0, -1) : m[2])
    i = lt + m[0].length
    // implicit closes
    if (tag === 'li') {
      let p: HtmlNode | null = cur
      while (p && !LIST_SCOPE.has(p.tag) && p.tag !== 'li') p = p.parent
      if (p && p.tag === 'li' && p.parent) cur = p.parent
    } else if (BLOCK_CLOSES_P.has(tag) && cur.tag === 'p') {
      cur = cur.parent ?? root
    } else if ((tag === 'tr' || tag === 'td' || tag === 'th') && (cur.tag === 'td' || cur.tag === 'th' || (tag === 'tr' && cur.tag === 'tr'))) {
      cur = cur.parent ?? root
    }
    const el = makeEl(tag, attrs, cur)
    cur.children.push(el)
    if (VOID.has(tag) || selfClose) continue
    if (RAW_TEXT.has(tag)) {
      const closeRe = new RegExp(`</${tag}\\s*>`, 'i')
      const rest = html.slice(i)
      const cm = closeRe.exec(rest)
      const body = cm ? rest.slice(0, cm.index) : rest
      if (body) el.children.push({ type: 'text', tag: '#text', attrs: {}, children: [], text: body, parent: el, depth: el.depth + 1 })
      i += cm ? cm.index + cm[0].length : rest.length
      continue
    }
    if (el.depth < MAX_DEPTH) cur = el
  }
  return root
}

export function walk(node: HtmlNode, fn: (n: HtmlNode) => boolean | void): void {
  for (const c of node.children) {
    if (c.type !== 'element') continue
    if (fn(c) === false) continue
    walk(c, fn)
  }
}

export function findAll(node: HtmlNode, pred: (n: HtmlNode) => boolean): HtmlNode[] {
  const out: HtmlNode[] = []
  walk(node, (n) => {
    if (pred(n)) out.push(n)
  })
  return out
}

/** Text of a node, block-level boundaries and <br> as newlines. */
export function textOf(node: HtmlNode): string {
  const parts: string[] = []
  const rec = (n: HtmlNode) => {
    if (n.type === 'text') {
      parts.push(decodeEntities(n.text))
      return
    }
    if (n.tag === 'script' || n.tag === 'style') return
    if (n.tag === 'br') {
      parts.push('\n')
      return
    }
    const block = /^(p|div|li|ul|ol|h[1-6]|tr|section)$/.test(n.tag)
    if (block) parts.push('\n')
    for (const c of n.children) rec(c)
    if (block) parts.push('\n')
  }
  rec(node)
  return parts.join('').replace(/[   ]/g, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim()
}

export const rawTextOf = (node: HtmlNode): string => node.children.map((c) => (c.type === 'text' ? c.text : '')).join('')
