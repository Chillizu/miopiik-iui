// Serialized along with bootstrap. Cache only the glyphs this document uses.
function enhanceControls(port, send, drawIcon, bindRangePaint) {
  const cache = new Map()
  const icons = 'mi-icon,i[data-lucide],span[data-lucide]'
  const selector = icons + ',input[type=range]'
  const pending = new Set()
  function paint(el) {
    const name = el.getAttribute('name') || el.getAttribute('data-lucide')
    el.querySelector(':scope > svg[data-mi-glyph]')?.remove()
    if (!name || !/^[a-zA-Z0-9_-]{1,72}$/u.test(name)) return
    if (!cache.has(name)) {
      if (cache.size >= 256) return
      cache.set(name, null)
      send({ kind: 'glyph', name })
    }
    const spec = cache.get(name)
    if (!spec) return
    if (el.hasAttribute('tone')) el.dataset.miTone = el.getAttribute('tone')
    drawIcon(el, spec, el.getAttribute('label') || el.getAttribute('aria-label'))
  }
  port.addEventListener('message', ({ data }) => {
    if (data?.kind !== 'glyph' || !cache.has(data.name)) return
    cache.set(data.name, data.spec)
    for (const el of document.querySelectorAll(icons)) {
      if ((el.getAttribute('name') || el.getAttribute('data-lucide')) === data.name) paint(el)
    }
  })
  let controller
  function ranges() {
    controller?.abort()
    controller = new AbortController()
    bindRangePaint(document.body, (node, type, fn) => node.addEventListener(type, fn, { signal: controller.signal }), 128)
  }
  function scan(el) {
    if (el.nodeType !== 1) return
    if (el.matches(selector)) pending.add(el)
    for (const item of el.querySelectorAll(selector)) pending.add(item)
  }
  function flush() {
    let refresh = false
    for (const el of pending) {
      if (!el.isConnected || el.closest('pre,code')) continue
      if (el.matches('input[type=range]')) refresh = true
      else paint(el)
    }
    if (refresh) ranges()
    pending.clear()
  }
  scan(document.body)
  flush()
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.target.matches(selector) || record.target.querySelector(':scope > svg[data-mi-glyph]')) pending.add(record.target)
      } else for (const node of record.addedNodes) scan(node)
    }
    flush()
  }).observe(document.body, { subtree: true, childList: true, attributeFilter: ['name','data-lucide','min','max','value'] })
}

// Only this function runs inside the opaque document. No host closures cross the boundary.
function bootstrap(observePanel, enhanceControls, drawIcon, bindRangePaint) {
  const nonce = document.currentScript.nonce
  function start(event) {
    if (event.source !== parent || event.ports.length !== 1 || event.data?.kind !== 'init') return
    removeEventListener('message', start)
    const port = event.ports[0]
    const send = port.postMessage.bind(port)
    const style = document.createElement('style')
    document.head.append(style)
    style.textContent = event.data.css
    port.onmessage = ({ data }) => { if (typeof data === 'string') style.textContent = data }
    const request = (kind, text) => {
      if (navigator.userActivation.isActive && typeof text === 'string' && text.length <= 2048) {
        snapshot.skipAuto()
        send({ kind, text })
      }
    }
    const snapshot = observePanel(send)
    Object.defineProperty(window, 'dsh', { value: Object.freeze({
      copy: text => request('copy', text),
      draft: text => request('draft', text),
      context: snapshot.context,
    }) })
    addEventListener('error', () => send({ kind: 'error' }), { once: true })
    addEventListener('unhandledrejection', () => send({ kind: 'error' }), { once: true })
    const template = document.createElement('template')
    template.innerHTML = event.data.html
    const scripts = [...template.content.querySelectorAll('script')]
      .filter(node => !node.hasAttribute('src') && ['', 'text/javascript', 'application/javascript'].includes((node.getAttribute('type') || '').trim().toLowerCase()))
      .map(node => node.textContent)
    for (const node of template.content.querySelectorAll('script')) node.remove()
    document.body.replaceChildren(template.content)
    new ResizeObserver(() => {
      send({ kind: 'height', value: Math.ceil(document.body.getBoundingClientRect().height) })
    }).observe(document.body)
    // Body markup may already have native event handlers. Run classic inline scripts in order.
    for (const source of scripts) {
      const script = document.createElement('script')
      script.nonce = nonce
      script.textContent = source
      document.body.append(script)
    }
    enhanceControls(port, send, drawIcon, bindRangePaint)
    snapshot.publish()
  }
  addEventListener('message', start)
}

function shell() {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))
  const policy = [
    "default-src 'none'", "script-src 'nonce-" + nonce + "'", "script-src-attr 'unsafe-inline'",
    "style-src 'unsafe-inline'", "img-src data:", "connect-src 'none'", "worker-src 'none'",
    "frame-src 'none'", "base-uri 'none'", "form-action 'none'",
  ].join('; ')
  return '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
    policy + '"><body><script nonce="' + nonce + '">(' + bootstrap.toString() + ')(' + [observePanel, enhanceControls, drawIcon, bindRangePaint].map(fn => fn.toString()).join(',') + ')</script>'
}

export function validSource(html) {
  return typeof html === 'string' && html.length <= 65536 && !!html.trim() && new TextEncoder().encode(html).length <= 65536
}

export function readRequest(data) {
  const { kind, text } = data ?? {}
  if (kind !== 'copy' && kind !== 'draft') return null
  if (typeof text !== 'string' || !text.trim() || text.length > 2048 || !text.isWellFormed()) return null
  if (/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ue100-\ue11d\ufffc]/u.test(text)) return null
  if (kind === 'draft' && text.trimStart().startsWith('/')) return null
  return { kind, text }
}

// Caller owns the trusted Run/Stop UI. Only pass reviewed samples in a disposable profile.
export function mountScript(container, html, getCss, onRequest, onError) {
  if (!validSource(html)) throw new Error('需要非空的 HTML 片段，最多 64 KiB')
  const frame = document.createElement('iframe')
  frame.title = 'IUI JavaScript'
  frame.sandbox = 'allow-scripts'
  frame.referrerPolicy = 'no-referrer'
  frame.allow = "clipboard-read 'none'; clipboard-write 'none'; camera 'none'; microphone 'none'; geolocation 'none'"
  frame.style.cssText = 'display:block;border:0;width:100%;height:96px'
  const { port1, port2 } = new MessageChannel()
  // srcdoc inherits the chat page URL as document.baseURI. Keep that URL out of this frame.
  const url = URL.createObjectURL(new Blob([shell()], { type: 'text/html' }))
  let started = false
  let disposed = false
  let resize = 0
  let last = -Infinity
  const theme = new MutationObserver(() => port1.postMessage(getCss()))
  const timeout = setTimeout(() => {
    stop()
    onError('片段启动超时，已停止')
  }, 5000)
  function stop() {
    if (disposed) return
    disposed = true
    clearTimeout(timeout)
    theme.disconnect()
    URL.revokeObjectURL(url)
    cancelAnimationFrame(resize)
    port1.close()
    port2.close()
    frame.remove()
  }
  port1.onmessage = ({ data }) => {
    if (disposed) return
    if (data?.kind === 'height' && Number.isFinite(data.value)) {
      cancelAnimationFrame(resize)
      resize = requestAnimationFrame(() => {
        clearTimeout(timeout)
        frame.style.height = Math.max(64, Math.min(900, data.value)) + 'px'
        frame.setAttribute('data-iui-ready', '')
      })
    } else if (data?.kind === 'glyph') {
      iconSpec(data.name).then(spec => {
        if (!disposed && spec) port1.postMessage({ kind: 'glyph', name: data.name, spec })
      })
    } else if (data?.kind === 'context') {
      const request = readRequest({ kind: 'copy', text: data.text })
      if (!request || request.text.length > 1024) return
      try {
        const value = JSON.parse(request.text)
        if (value === null || (typeof value === 'object' && !Array.isArray(value))) {
          onRequest({ kind: 'context', interacted: data.interacted === true, text: value ? JSON.stringify(value) : '' })
        }
      } catch {}
    } else if (data?.kind === 'error') {
      onError('片段运行出错')
    } else {
      const action = readRequest(data)
      if (!action || performance.now() - last < 350) return
      last = performance.now()
      onRequest(action)
    }
  }
  frame.onload = () => {
    if (disposed) return
    if (started) {
      stop()
      onError('片段已离开初始文档，已停止')
      return
    }
    started = true
    // The recipient has an opaque origin. Transfer once, to this specific WindowProxy.
    frame.contentWindow.postMessage({ kind: 'init', html, css: getCss() }, '*', [port2])
    for (const node of [document.body, document.documentElement]) {
      theme.observe(node, { attributeFilter: ['data-ds-dark-theme', 'style'] })
    }
  }
  frame.src = url
  container.append(frame)
  return stop
}
