    function copyTextToClipboard(text) {
      let clipboard = null
      try {
        clipboard = typeof navigator === 'undefined' ? null : navigator.clipboard
      } catch {
        clipboard = null
      }
      if (clipboard === null || clipboard === undefined) return Promise.resolve('unsupported')
      try {
        return Promise.resolve(clipboard.writeText(String(text))).then(() => 'ok', () => 'unsupported')
      } catch {
        return Promise.resolve('unsupported')
      }
    }

    const HTML_FRAME_MIN = 28
    const HTML_FRAME_MAX = 1600

    function htmlFrameSource(stripped) {
      const csp = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; base-uri \'none\'; form-action \'none\'">'
      const theme = FRAME_THEME.readHostTheme(typeof document === 'undefined' ? null : document)
      // The browser opens the document head for the first meta tag. Keep the
      // policy ahead of all authored content, including comments and styles.
      return '<!doctype html>' + csp + FRAME_THEME.framePresetStyle(theme) + stripped
    }

    function IuiHtmlFrame(props) {
      // 主题变化只替换预设 CSS，srcdoc 变化会重置用户已展开的 details、已选的 radio 等。
      const doc = React.useMemo(() => htmlFrameSource(props.markup), [props.markup])
      const frameRef = React.useRef(null)
      const measure = React.useCallback((event) => {
        // onLoad 事件里拿 currentTarget（ref 在某些宿主渲染器里不可用），挂载期用 ref。
        const frame = event?.type === 'load' ? event.currentTarget : frameRef.current
        if (frame === null || frame === undefined) return
        try {
          const inner = frame.contentDocument
          if (inner === null || inner === undefined) return
          const root = inner.documentElement
          const body = inner.body
          // 直接把 scrollHeight 当内容高度是错的：内容不足时 html 会被视口撑满，
          // scrollHeight 就等于当前帧高（实测高提示 900 时永远收不回来）。
          // 先把帧临时压到 0 让内容自然定型，量完立刻还原——同一帧内完成，不产生可见闪烁。
          const previous = frame.style.height
          frame.style.height = '0px'
          const next = Math.max(
            root === null ? 0 : root.scrollHeight,
            body === null ? 0 : body.scrollHeight,
            body === null ? 0 : body.getBoundingClientRect?.().height ?? 0,
          )
          frame.style.height = previous
          if (next > 0) {
            const applied = Math.min(HTML_FRAME_MAX, Math.max(HTML_FRAME_MIN, Math.ceil(next)))
            // 高度只作用于这个 DOM 节点，不重挂载含原生交互状态的文档。
            frame.style.height = (applied + Math.max(0, frame.offsetHeight - frame.clientHeight)) + 'px'
          }
        } catch {
          // 读不到尺寸（跨源/未就绪）：保持初始高度，不影响文档本身
        }
      }, [])
      React.useEffect(() => {
        const frame = frameRef.current
        if (!frame) return undefined
        let disposeElements
        let observer
        let body
        let pending
        const schedule = () => {
          if (pending !== undefined) return
          pending = requestAnimationFrame(() => {
            pending = undefined
            measure()
          })
        }
        const detach = () => {
          disposeElements?.()
          disposeElements = undefined
          observer?.disconnect()
          body?.removeEventListener('toggle', measure, true)
          if (pending !== undefined) cancelAnimationFrame(pending)
          pending = undefined
        }
        // 只观察内部正文，避免把外层高度的写入当作新内容。srcdoc 更换后重新绑定。
        const watch = () => {
          const inner = frame.contentDocument
          if (body && body === inner?.body) return
          detach()
          body = inner?.body
          if (!body || inner.readyState === 'loading') { body = undefined; return }
          body.addEventListener('toggle', measure, true)
          if (inner.URL === 'about:srcdoc') INLINE_MARKS.mountFrameMarks(body)
          if (!props.streaming && inner.URL === 'about:srcdoc') {
            const ctrl = new frame.contentWindow.AbortController()
            disposeElements = () => ctrl.abort()
            bindRangePaint(body, (node, type, fn) => node.addEventListener(type, fn, { signal: ctrl.signal }), 128)
          }
          if (typeof ResizeObserver === 'function') {
            observer = new frame.contentWindow.ResizeObserver(schedule)
            observer.observe(body)
          }
          measure()
        }
        const syncTheme = () => {
          const preset = frame.contentDocument?.querySelector('style[' + FRAME_THEME.FRAME_PRESET_ATTR + ']')
          if (!preset) return
          const css = FRAME_THEME.framePresetCss(FRAME_THEME.readHostTheme(frame.ownerDocument))
          if (preset.textContent !== css) preset.textContent = css
        }
        const themeObserver = new MutationObserver(syncTheme)
        for (const host of [frame.ownerDocument.documentElement, frame.ownerDocument.body]) {
          themeObserver.observe(host, { attributeFilter: ['data-ds-dark-theme', 'style'] })
        }
        frame.addEventListener('load', watch)
        frame.addEventListener('load', syncTheme)
        watch()
        return () => {
          themeObserver.disconnect()
          frame.removeEventListener('load', syncTheme)
          frame.removeEventListener('load', watch)
          detach()
        }
      }, [measure, doc, props.streaming])
      const frame = h('iframe', {
        key: props.streaming ? 'streaming' : doc,
        ref: frameRef,
        'data-miopiik-html-doc': '1',
        sandbox: 'allow-same-origin',
        srcdoc: doc,
        title: props.title,
        loading: 'lazy',
        onLoad: measure,
        style: { ...props.frameStyle, boxSizing: 'border-box', height: props.initial },
      })
      return frame
    }

    function renderHtmlBlock(raw, streaming = false) {
      if (typeof raw !== 'string' || raw.trim() === '') return null
      if (raw.length > 262144) {
        return h('div', { 'data-miopiik-html-fallback': 'oversize', style: { fontSize: 12, color: C.muted } }, '（HTML 文档超出 256KB 预算，未渲染）')
      }
      const hint = /<!--\s*height:\s*([0-9]{2,4})\s*-->/.exec(raw.slice(0, 600))
      const initial = Math.min(HTML_FRAME_MAX, Math.max(HTML_FRAME_MIN, hint === null ? 320 : Number(hint[1])))
      const stripped = raw.replace(/<script[\s\S]*?<\/script\s*>/giu, '')
      const titleMatch = /<title>([\s\S]{0,120}?)<\/title>/iu.exec(stripped)
      // srcdoc 是「属性值 → 文档」的二次解析：再转义一次会让 &lt; 变成字面量、
      // 并把 class="x" 洗成未加引号的 class=&quot;x&quot;（类名带引号 → 所有 class 选择器静默失效）。
      // 直接交给 srcdoc（setAttribute 不做实体解码），文档里的实体与引号原样生效。
      return h(IuiHtmlFrame, {
        markup: stripped, streaming,
        title: titleMatch === null ? '内嵌 HTML 文档（无脚本沙箱）' : String(titleMatch[1]).trim(),
        initial,
        frameStyle: { width: '100%', border: 'none', background: 'transparent', display: 'block', minWidth: 0, maxWidth: '100%' },
      })
    }
