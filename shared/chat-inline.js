import { inlineFragment, parseInlineMarks } from './inline-marks.js'

// DSH exposes a fence slot but no inline slot. Keep the native Markdown renderer,
// its file/link gestures and its React-owned text nodes (including empty ones).
const ROW = '[data-chat-flow-kind="assistant-step"]:not([data-chat-group-part="reasoning"])'
const LIVE = '[data-slot="conversation.chat.node"] > [data-streaming="true"] > div > div'
const SOURCE = '[data-text-interaction-source], ' + LIVE
const PROSE = 'p,li,th,td,h1,h2,h3,h4,h5,h6,em,strong,del,blockquote'
const SKIP = [
  'pre', 'code', 'kbd', 'samp', 'a', 'button', 'textarea', 'select', 'svg', 'math', '.katex',
  '[contenteditable]', '[data-variant="think"]', '[data-markdown-variant="compact"]',
  '[data-iui-output]', '[data-mi-inline-run]', '[data-slot="conversation.chat.markdown.fence"]',
].join(',')

function proseSource(el) {
  if (!el.isConnected || !el.matches(PROSE) || el.closest(SKIP)) return
  const source = el.closest(SOURCE)
  if (source?.closest('[data-chat-flow-kind]')?.matches(ROW)) return source
}

// The host can split an inline HTML pair into opening tag, text and closing
// tag nodes. Only join adjacent text siblings, never across Markdown elements.
function decorate(parent, streaming, restore) {
  const changes = []
  const doc = parent.ownerDocument
  for (let node = parent.firstChild; node;) {
    if (node.nodeType !== 3) { node = node.nextSibling; continue }
    const texts = []
    while (node?.nodeType === 3) {
      texts.push([node, node.data])
      node = node.nextSibling
    }
    let source = texts.map(pair => pair[1]).join('')
    if (!source.includes('<')) continue
    const marks = parseInlineMarks(source)
    if (!streaming) restore?.(parent, source, marks)
    // While a tag is arriving, show its words without flashing unfinished markup.
    // On settlement literal text always wins for malformed/unfinished input.
    const tail = streaming && /<(?:mi-(?:tag|icon|number|meter)|mark)\b[^<>\r\n]{0,192}(?:>([^<>\r\n]{0,160})(?:<\/[a-z-]*)?)?$/u.exec(source)
    if (tail && tail.index >= (marks.at(-1)?.end ?? 0)) {
      source = source.slice(0, tail.index) + (tail[1] ?? '')
    } else if (!marks.length) continue
    const span = doc.createElement('span')
    span.dataset.miInlineRun = ''
    span.append(inlineFragment(doc, source, marks))
    parent.insertBefore(span, texts[0][0])
    for (const [text] of texts) text.data = ''
    changes.push({ span, texts })
  }
  if (!changes.length) return
  return () => {
    for (const { span, texts } of changes) {
      span.remove()
      // A later host commit may already have replaced or updated these nodes.
      for (const [text, original] of texts) {
        if (text.parentNode === parent && !text.data) text.data = original
      }
    }
  }
}

/** Scope work to changed prose, including virtualized history and stream → settled transitions. */
export function mountChatInline(doc, decorateSource, restore) {
  const settled = el => decorateSource && el.matches('[data-text-interaction-source]') &&
    el.closest('[data-chat-flow-kind]')?.matches(ROW) && !el.closest(SKIP + ',[data-streaming="true"]')
  const candidate = el => el.matches(PROSE) || settled(el)
  const targets = decorateSource ? PROSE + ',[data-text-interaction-source]' : PROSE
  if (!doc?.body || typeof MutationObserver !== 'function') return
  const active = new Map()
  const dirty = new Set()
  const scan = el => {
    if (candidate(el)) dirty.add(el)
    if (!el.childElementCount) return
    if (el.closest(ROW)) {
      for (const child of el.querySelectorAll(targets)) dirty.add(child)
    } else {
      for (const row of el.querySelectorAll(ROW)) scan(row)
    }
  }
  const observer = new MutationObserver(records => {
    let removed = false
    for (const record of records) {
      const el = record.type === 'characterData' ? record.target.parentElement : record.target
      if (!el) continue
      if (record.type === 'attributes') {
        if (active.has(el) || settled(el)) dirty.add(el)
        for (const child of el.querySelectorAll(targets)) dirty.add(child)
        continue
      }
      if (active.has(el) || candidate(el)) dirty.add(el)
      for (const child of record.addedNodes) if (child.nodeType === 1) scan(child)
      if (record.removedNodes.length) removed = true
    }
    if (removed) for (const el of active.keys()) if (!el.isConnected || (!settled(el) && !proseSource(el))) dirty.add(el)
    if (dirty.size) flush()
  })
  const flush = () => {
    // Ignore our own synchronous, text-only writes. No timers or rescanning the chat on every token.
    observer.disconnect()
    try {
      for (const el of dirty) {
        active.get(el)?.()
        active.delete(el)
        if (el.isConnected && settled(el)) {
          const undo = decorateSource(el)
          if (undo) active.set(el, undo)
          continue
        }
        const source = proseSource(el)
        if (!source) continue
        const undo = decorate(el, source.matches(LIVE), restore)
        if (undo) active.set(el, undo)
      }
    } finally {
      dirty.clear()
      observer.observe(doc.body, {
        subtree: true, childList: true, characterData: true,
        attributeFilter: ['data-text-interaction-source', 'data-streaming', 'data-chat-flow-kind', 'data-chat-group-part'],
      })
    }
  }
  scan(doc.body)
  flush()
  return () => {
    observer.disconnect()
    for (const undo of active.values()) undo()
    active.clear()
  }
}
