// Only the settings action converts legacy syntax. A missing or mismatched
// entry leaves DSH's own Markdown intact.
let historyIndex = new Map()
const historyListeners = new Set()
const currentHistory = () => historyIndex
function subscribeHistory(fn) {
  historyListeners.add(fn)
  return () => historyListeners.delete(fn)
}

function publishHistory(rows) {
  const next = new Map()
  for (const { id, turn, step, fragments } of rows) {
    if (!Number.isInteger(step) || !Number.isInteger(turn)) continue
    // DSH conversation keys prefix the kind with its length. Assistant IDs are turn:step.
    const kind = 'assistant-step'
    const key = JSON.stringify([id, String(turn), kind.length + ':' + kind + turn + ':' + step])
    if (!next.has(key)) next.set(key, [])
    next.get(key).push(...fragments)
  }
  historyIndex = next
  for (const notify of historyListeners) notify()
}

function syncHistory(rows) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('miopiik-iui-history', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('fragments')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('fragments', rows ? 'readwrite' : 'readonly')
        const store = tx.objectStore('fragments')
        const request = !rows ? store.get('current') : rows.length ? store.put(rows, 'current') : store.clear()
        tx.onabort = () => reject(tx.error)
        tx.oncomplete = () => {
          publishHistory(rows ?? request.result ?? [])
          resolve()
        }
      } catch (error) { reject(error) } finally { db.close() }
    }
  })
}

function historyFragments(el, session) {
  const row = el?.closest('[data-chat-flow-kind]')
  if (row?.dataset.chatGroupPart !== 'response') return []
  const id = row.closest('[data-conversation-session]')?.dataset.conversationSession
  if (!id || (session && session !== id)) return []
  return historyIndex.get(JSON.stringify([id, row.dataset.chatTurn, row.dataset.chatNodeKey])) ?? []
}

function restoreInline(el, text, marks) {
  if (!historyIndex.size) return
  for (const item of historyFragments(el)) {
    if (item.lang !== 'inline' || !item.source) continue
    for (let start = text.indexOf(item.source); start >= 0;) {
      const end = start + item.source.length
      if (!marks.some(m => m.start < end && start < m.end)) marks.push({start, end, text: item.value})
      start = text.indexOf(item.source, end)
    }
  }
  marks.sort((a, b) => a.start - b.start)
}

function mountIuiHistory() {
  const mount = () => CHAT_INLINE.mountChatInline(document, recoverFigure, restoreInline)
  let stop = mount()
  const unsubscribe = subscribeHistory(() => { stop(); stop = mount() })
  syncHistory().catch(() => {}) // Storage may be disabled.
  return () => { unsubscribe(); stop() }
}

function HistoryFence(props) {
  const { sessionId, code, lang, children } = props
  const index = React.useSyncExternalStore(subscribeHistory, currentHistory)
  const ref = React.useRef(null)
  const [match, setMatch] = React.useState(null)
  React.useLayoutEffect(() => {
    const item = historyFragments(ref.current, sessionId).find(f => f.lang === lang && f.source === code)
    setMatch(item)
  }, [index, sessionId, code, lang])
  let content = children
  if (match && match.source === code && match.lang === lang) {
    if (lang === 'iui') content = renderHtmlBlock(match.value) ?? children
    else if (validSource(code)) content = h(ScriptPanel, { ...props, key: sessionId + ':' + code })
  }
  return h('div', { ref, 'data-iui-history': content === children ? undefined : lang }, content)
}
