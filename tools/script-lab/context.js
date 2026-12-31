// One input attachment covers the live panels of this session. No DOM scraping.
const livePanels = new Map()
const labListeners = new Set()
const autoKey = 'miopiik.iui.autoContext'
const autoChange = 'miopiik:auto-context'
function autoEnabled() {
  try { return localStorage.getItem(autoKey) !== '0' } catch { return false }
}
function useAutoContext() {
  return React.useSyncExternalStore(subscribeAuto, autoEnabled)
}
function subscribeAuto(notify) {
  window.addEventListener(autoChange, notify)
  window.addEventListener('storage', notify)
  return () => {
    window.removeEventListener(autoChange, notify)
    window.removeEventListener('storage', notify)
  }
}
function AutoContextSetting() {
  const enabled = useAutoContext()
  const [error, setError] = React.useState(false)
  const label = '自动引用 IUI 状态'
  function toggle() {
    try {
      localStorage.setItem(autoKey, enabled ? '0' : '1')
      window.dispatchEvent(new Event(autoChange))
      setError(false)
    } catch { setError(true) }
  }
  return h('div', { style: IUI_PAGE.switchRow },
    h('span', { style: IUI_PAGE.switchLabel }, label),
    h('span', { style: { ...IUI_PAGE.hint, flex: 1 } }, error ? '无法保存，请检查浏览器存储权限。' :
      '本浏览器所有会话 · 操作后随下一条消息发送。点击标签查看，删除可跳过本次。关闭不移除已有标签。'),
    h(IuiToggle, { label, enabled, onToggle: toggle }))
}
let interaction = 0
function subscribePanels(notify) {
  labListeners.add(notify)
  return () => labListeners.delete(notify)
}
function latestAction(sessionId) {
  let latest = 0
  for (const p of livePanels.values()) if (p.sessionId === sessionId) latest = Math.max(latest, p.action)
  return latest
}
function updatePanel(id, sessionId, text, interacted = false) {
  if (!text) livePanels.delete(id)
  else livePanels.set(id, { sessionId, text, action: interacted ? ++interaction : livePanels.get(id)?.action ?? 0 })
  for (const notify of labListeners) notify()
}
function currentContext(sessionId, onlyTouched = false) {
  return [...livePanels.values()].filter(p => p.sessionId === sessionId && (!onlyTouched || p.action)).map(p => p.text).join('\n')
}
function sourceLocation(text) {
  const { file, line } = JSON.parse(text)
  if (typeof file !== 'string' || !/^[\p{L}\p{N}_-][\p{L}\p{N}_. -]*(?:\/[\p{L}\p{N}_-][\p{L}\p{N}_. -]*)*$/u.test(file)
    || !Number.isSafeInteger(line) || line < 1 || line > 1000000) return null
  return { file, line }
}
// Fold pending inbox drafts as well as messages persisted before the pre-step migration.
function StatePreview({ text }) {
  return h('span', { 'data-iui-preview': '', style: { display: 'block', maxHeight: 210, overflow: 'auto',
    padding: '6px 10px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 13, lineHeight: 1.6 } },
    text.split('\n').map((line, i) => {
      const data = JSON.parse(line)
      return h('span', { key: i, style: { display: 'block' } }, Object.entries(data).map(([key, value]) => {
        const show = v => typeof v === 'boolean' ? (v ? '是' : '否') : typeof v === 'object' ? JSON.stringify(v) : String(v)
        const items = key === '最近操作' && Array.isArray(value) ? value.map(a =>
          a && typeof a === 'object' ? [a.区域, a.附近, a.操作, a.原值 != null ? show(a.原值) + ' → ' + show(a.值) : a.值, a.反馈].filter(x => x != null).join(' · ') : show(a)
        ).join('\n') : key === '当前同组样式突出项' && Array.isArray(value)
          ? value.map(a => Array.isArray(a) ? a.join(' · ') : show(a)).join('\n') : show(value)
        return h('span', { key, style: { display: 'block' } }, h('b', null, key + '  '), items)
      }))
    }))
}
const chipStyle = { color: 'inherit', background: 'transparent', cursor: 'pointer', border: '1px solid color-mix(in srgb,currentColor 22%,transparent)', borderRadius: 12, padding: '2px 8px', fontSize: 12 }
function SentState({ node, interactive }) {
  const [open, toggle] = React.useState(false)
  return interactive ? h('span', null, h('button', { type: 'button', style: chipStyle, 'aria-expanded': open,
    onClick: e => { e.stopPropagation(); toggle(!open) } }, 'IUI · 已引用状态'), open && h(StatePreview, { text: node.data.text })) : '［IUI 状态］'
}
function registerContext(ctx) {
  const previews = new Map()
  const id = 'miopiik-iui-state'
  ctx.uiConversation.userText.register({ id, order: 15, match(text, from) {
    const prefixes = /【IUI(?: 页面数据|:v1:[0-9a-f-]{36})】/gu
    prefixes.lastIndex = from
    for (let match; (match = prefixes.exec(text));) {
      const start = match.index
      const offset = prefixes.lastIndex
      const nl = text.indexOf('\n', offset)
      const end = nl < 0 ? text.length : nl
      if (end - offset > 1024) continue
      const raw = text.slice(offset, end)
      try {
        if (raw.startsWith('{') && JSON.stringify(JSON.parse(raw)) === raw) return { id, start, end, data: { text: raw } }
      } catch {}
    }
  } })
  const slot = 'conversation.user.text.node'
  ctx.slots.inject(slot, () => ctx.slots.register({ name: slot, key: id, priority: 100 }, SentState))
  const attached = new Map()
  const source = 'miopiik-iui'
  ctx.effect(() => ctx.inputTriggers.registerSource({
    trigger: '@', name: source, order: 50, candidates: async () => [], onPick() {},
    openReference(session, { ref }) {
      if (!attached.has(ref) || !previews.has(ref)) return false
      previews.get(ref)()
      return true
    },
    codec: {
      clipboardText: () => '[IUI]',
      async serialize(ref) {
        const snapshot = attached.get(ref)
        if (!snapshot) throw new Error('IUI 引用已失效，请移除后重新引用')
        return snapshot.split('\n').map(line => '【IUI:v1:' + ref + '】' + line).join('\n') + '\n'
      },
    },
  }), 'IUI Lab context')
  function ContextDock({ sessionId, useInput, useAccess }) {
    const auto = useAutoContext()
    const latest = React.useSyncExternalStore(subscribePanels, () => latestAction(sessionId))
    const [manual, setManual] = React.useState(null)
    const all = React.useSyncExternalStore(subscribePanels, () => currentContext(sessionId))
    const touched = React.useSyncExternalStore(subscribePanels, () => currentContext(sessionId, true))
    const ref = React.useMemo(() => crypto.randomUUID(), [sessionId])
    const existing = useInput(s => s.occurrences.find(o => o.source === source)?.ref)
    const linked = existing === ref
    const text = linked && manual !== ref ? touched : all
    const phase = useInput(s => s.phase)
    const plain = phase === 'plain'
    const command = useInput(s => /^\s*\//u.test(s.draft))
    const history = React.useMemo(() => ({ seen: latest, linked: false, dismissed: false }), [sessionId])
    const allowed = useAccess('session/prompt') && plain
    React.useLayoutEffect(() => {
      if (linked && text && text.length <= 2048) attached.set(ref, text)
      return () => { attached.delete(ref) }
    }, [text, linked, ref])
    const [expanded, expand] = React.useState(null)
    const open = expanded === ref && linked
    React.useLayoutEffect(() => {
      if (!linked) { expand(null); return }
      previews.set(ref, () => expand(old => old === ref ? null : ref))
      return () => { previews.delete(ref) }
    }, [linked, ref])
    React.useEffect(() => {
      if (history.linked && !linked) {
        history.dismissed = !history.sending
        setManual(null)
      }
      if (!all || phase === 'sending') history.dismissed = false
      history.sending = phase === 'sending'
      history.linked = linked
      // A stopped frame must not leave an empty draft blocked. Never rebuild user text or other chips.
      if (linked && !text && plain && manual !== ref) {
        const scope = ctx.sessions.scope(sessionId)
        const input = scope?.get('conversation')?.input.for(scope)
        const state = input?.state.getSnapshot()
        if (state?.draft.trim() === '[IUI]' && state.occurrences.length === 1 &&
            state.occurrences[0].ref === ref && !state.attachmentIds.length) input.setDraft('')
      }
      if (latest <= history.seen) return
      history.seen = latest
      if (auto && allowed && !command && !existing && !history.dismissed && touched && touched.length <= 2048) attach(false)
    }, [history, latest, all, touched, linked, existing, phase, auto, allowed, command, manual, ref, sessionId, text, plain])
    if (!existing && (auto || !text)) return null
    function attach(explicit = true) {
      const scope = ctx.sessions.scope(sessionId)
      const input = scope?.get('conversation')?.input.for(scope)
      if (input && allowed && input.addReferences([{ source, ref, label: 'IUI · 当前状态', clipboardText: '[IUI]' }])) setManual(explicit ? ref : null)
    }
    return h('div', { 'data-iui-context': '', style: { fontSize: 13, padding: '2px 8px' } },
      !text || text.length > 2048 || (existing && !linked) ? 'IUI 状态不可用，请删除输入框中的引用' :
        linked ? (open && h(React.Fragment, null,
          h('button', { type: 'button', style: chipStyle, onClick: () => expand(null) }, '收起状态'),
          h(StatePreview, { text }))) :
          h('button', { type: 'button', style: chipStyle, disabled: !allowed, onClick: e => { if (e.isTrusted) attach() } }, '引用全部 IUI 状态'))
  }
  const name = 'conversation.input.dock'
  ctx.slots.inject(name, () => ctx.slots.register({name, id: source + '/context'}, ContextDock))
}
