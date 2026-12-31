// The trusted controls are siblings of the frame.
function ScriptPanel({ code, useAccess, useSession, sessionId, openFile, offerDraft }) {
  const [location, setLocation] = React.useState(null)
  const ref = React.useRef(null)
  const [running, setRunning] = React.useState(false)
  const [pending, setPending] = React.useState(null)
  const [status, setStatus] = React.useState('')
  const permitted = useAccess('session/prompt') === true
  const active = useSession(s => s.openState === 'open' && !s.removed &&
    (!s.subagent || s.subagent.address.mode === 'continuable'))
  React.useLayoutEffect(() => {
    if (!running) return
    const id = Symbol()
    const stop = mountScript(ref.current, code,
      () => FRAME_THEME.framePresetCss(FRAME_THEME.readHostTheme(document)),
      request => {
        if (request.kind === 'context') {
          updatePanel(id, sessionId, request.text, request.interacted)
          setLocation(request.text ? sourceLocation(request.text) : null)
        } else {
          setStatus('')
          setPending(previous => previous ?? request)
        }
      },
      message => { setPending(null); setStatus(message); setRunning(false) })
    return () => { stop(); updatePanel(id, sessionId, '') }
  }, [running, code, sessionId])
  const row = { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }
  function button(label, action) {
    return h('button', {
      type: 'button', onClick: event => { if (event.isTrusted) action() },
      style: { border: '1px solid ' + C.border, borderRadius: 9, padding: '5px 12px',
        font: 'inherit', background: 'transparent', color: C.text, cursor: 'pointer' },
    }, label)
  }
  function copy() {
    const text = pending.text
    copyTextToClipboard(text).then(result => {
      if (result === 'ok') setPending(current => current === pending ? null : current)
      setStatus(result === 'ok' ? '已复制' : '请手动选中并复制文本')
    })
  }
  function draft() {
    let result = 'blocked'
    try {
      if (active && permitted) result = offerDraft(pending.text)
    } catch { /* stale or unavailable session */ }
    if (result === 'applied') setPending(null)
    setStatus(result === 'applied' ? '已填入草稿，尚未发送' :
      result === 'preserved' ? '已保留原草稿和附件' : '当前无法填入草稿')
  }
  return h('section', { 'data-iui-lab': '', style: { fontSize: 14, overflowWrap: 'anywhere' } },
    h('div', { style: row },
      button(running ? '停止' : '运行 JS', () => {
        setPending(null)
        setStatus('')
        setLocation(null)
        setRunning(!running)
      }),
      running && location && button('打开 ' + location.file + ' L' + location.line, () => openFile(location)),
      h('span', { style: { color: C.muted } }, running ? 'JS 运行中' : '仅运行已审阅的代码')),
    h('details', null, h('summary', { style: { cursor: 'pointer' } }, '查看源码'),
      h('pre', { style: { maxHeight: 300, overflow: 'auto', whiteSpace: 'pre-wrap' } }, code)),
    h('div', { ref }),
    pending && h('aside', { style: { padding: 12, border: '1px solid ' + C.border, borderRadius: 12 } },
      h('strong', null, pending.kind === 'draft' ? 'DSH · 预览草稿' : 'DSH · 预览复制内容'),
      h('div', { dir: 'auto', style: { margin: '8px 0', whiteSpace: 'pre-wrap', userSelect: 'text' } }, pending.text),
      h('div', { style: row },
        pending.kind === 'draft' && permitted && active && button('填入空草稿', draft),
        button('确认复制', copy), button('取消', () => { setPending(null); setStatus('') }))),
    h('span', { role: 'status' }, status))
}

function registerScriptLab(ctx) {
  if (ctx.inputTriggers) registerContext(ctx)
  const name = 'conversation.chat.markdown.fence'
  for (const key of ['iui', 'iui-js', 'html']) ctx.slots.inject(name, () => ctx.slots.register({
    name, key, id: 'miopiik-iui/fence/' + key,
    inject(sessionId) {
      const binding = ctx.sessions.binding(sessionId)
      const conversation = ctx.sessions.scope(sessionId)?.get('conversation')
      return { openFile({ file, line }) {
        if (!binding || binding !== ctx.sessions.binding(sessionId)) return
        const path = (binding.session.workingDirectory() + '/' + file).split('/').map(encodeURIComponent).join('/')
        ctx.sidebarRight.openResource('dsh-resource://file/session/' + encodeURIComponent(sessionId) + '/' + path, { params: { line } })
      }, offerDraft(text) {
        if (!binding || !conversation || binding !== ctx.sessions.binding(sessionId) ||
          conversation.blocks.storeFor(sessionId).getSnapshot() !== undefined) return 'blocked'
        return conversation.input.requestDraftInitialization(binding, { prompt: text, whenDraftExists: 'keep' })
      } }
    },
  }, function ScriptFence(props) {
    const { code, lang, streaming, children, sessionId } = props
    if (lang !== key || !iuiIsEnabled()) return children
    if (key !== 'html') return streaming ? children : h(HistoryFence, props)
    if (!validSource(code) && /<script\b|\bon[a-z]+\s*=/iu.test(code)) return children
    if (!needsScriptPanel(code)) return renderHtmlBlock(code, streaming) ?? children
    if (streaming || !validSource(code)) return children
    return h(ScriptPanel, { ...props, key: sessionId + ':' + code })
  }))
}
