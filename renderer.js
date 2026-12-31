/**
 * Standalone IUI renderer extracted from the verified MiOpIIk RC.
 * Scope: React h/React, IUI_AST, MIOPIIK_ML, C, SANS. No legacy Widget/Ink deps.
 * This source is bundled verbatim into client.js by tools/build.mjs.
 */
    function svgCanvas(width, height, children, label, { drawing = false, describedBy, fluid = false, x = 0, y = 0 } = {}) {
      return h(
        'svg',
        {
          viewBox: `${x} ${y} ${width} ${height}`,
          width,
          height,
          preserveAspectRatio: 'xMidYMid meet',
          role: drawing && children.some(mark => mark.type === MovablePoint) ? 'group' : 'img',
          'aria-label': label === undefined || label === '' ? undefined : label,
          'aria-describedby': describedBy,
          'data-iui-drawing': drawing ? '1' : undefined,
          style: { display: 'block', width: fluid ? '100%' : undefined, maxWidth: '100%', height: 'auto', margin: '0 auto', overflow: drawing ? 'hidden' : 'visible' },
        },
        ...children,
      )
    }

    const SANS_FALLBACK = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif'
    const SANS = `var(--dsw-font-family, ${SANS_FALLBACK})`

    function IuiNativeButton({ variant = 'outline', size = 'sm', className, ...props }) {
      const Comp = IUI_UI?.Button
      if (Comp) return h(Comp, { variant, size, ...(className === undefined ? {} : { className }), ...props })
      return h('button', { type: 'button', className: className ?? 'miopiik-ctl', ...props })
    }

    function IuiNativeSwitch({ checked, onChange, label, disabled, ...props }) {
      const Comp = IUI_UI?.Switch
      if (Comp) return h(Comp, { checked, onChange, label, disabled, ...props })
      return h('button', {
        type: 'button', role: 'switch', 'aria-checked': checked, 'aria-label': label, disabled,
        className: 'miopiik-ctl miopiik-switch', onClick: () => { if (!disabled) onChange(!checked) },
      }, h('span', { 'aria-hidden': true }))
    }

    function IuiNativeBadge({ tone, text, style }) {
      const Tag = IUI_UI?.Tag
      const normalized = tone === undefined || tone === null || tone === '' ? 'neutral' : String(tone)
      if (Tag) {
        const mapped = normalized === 'accent' ? 'solid' : normalized
        return h('span', { 'data-iui-badge': normalized, style: { display: 'inline-block', ...(style ?? {}) } }, h(Tag, { tone: mapped }, text))
      }
      const spec = INLINE_TOKENS.describeInlineNode({ type: 'badge', props: { tone: normalized, text } })
      const paint = INLINE_TOKENS.inlineBadgePaint(spec.tone, TONE_COLORS)
      return h('span', { ...spec.attrs, style: { ...spec.style, ...(style ?? {}), background: paint[0], color: paint[1] } }, spec.text)
    }

    function IuiNativeSegmented({ options, selectedIndex, onSelect, label, disabled }) {
      const id = React.useId()
      const Comp = IUI_UI?.SegmentedControl
      if (Comp && options.length >= 2) {
        const items = options.map((option, index) => ({ value: String(index), label: String(option?.label ?? '') }))
        return h(Comp, {
          id,
          value: selectedIndex >= 0 && selectedIndex < items.length ? String(selectedIndex) : '',
          options: items,
          onChange: (next) => onSelect(Number(next)),
          label: label || '选项',
          disabled: disabled === true,
        })
      }
      return h('div', { className: 'miopiik-choices miopiik-choice-set', role: 'group', 'aria-label': label || undefined },
        ...options.map((option, index) => h('button', {
          key: `${id}-${index}`, type: 'button', className: 'miopiik-ctl miopiik-choice',
          'aria-pressed': index === selectedIndex, disabled: disabled === true,
          onClick: () => onSelect(index),
        }, String(option?.label ?? ''))))
    }

    const DRAWING_COLORS = {
      text: C.text,
      muted: C.muted,
      border: C.border,
      surface: 'var(--dsw-alias-bg-layer-1, transparent)',
      accent: C.brand,
      neutral: C.idle,
      success: C.success,
      warning: C.warn,
      danger: C.error,
      info: C.brand,
      none: 'none',
    }
    const DRAWING_TAGS = { rect: 'rect', circle: 'circle', line: 'line', path: 'path', label: 'text' }

    // A checked drawing survives local interactions. Keep its fixed SVG attributes without retaining old drawings.
    const drawingShapePlans = new WeakMap()
    const drawingMeasuredBounds = new WeakMap()

    function getDrawingShapePlan(child) {
      const cached = drawingShapePlans.get(child)
      if (cached !== undefined) return cached
      const bindings = Object.entries(child.props).flatMap(([key, value]) => {
        const { scope } = IUI_AST.readBinding(value)
        return scope === undefined ? [] : [{ key, scope }]
      })
      const calculated = child.geometryExpressions !== undefined
      const dynamic = calculated || bindings.some(({ key }) => key !== 'when' && key !== 'is' && key !== 'weight')
      const plan = {
        props: dynamic ? undefined : IUI_AST.drawingProps(child.type, child.props),
        animated: calculated || bindings.some(({ scope }) => scope === 'state'),
      }
      drawingShapePlans.set(child, plan)
      return plan
    }

    function measureDrawingBounds(children, width, height) {
      const doc = globalThis.document
      if (doc?.body == null) return
      const samples = []
      for (const child of children) {
        if (drawingMeasuredBounds.has(child) || (child.type !== 'path' && child.type !== 'label')) continue
        const shape = getDrawingShapePlan(child).props
        if (shape == null) continue
        if (child.type === 'label') {
          const size = shape.size ?? 13
          const advance = shape.text.length * size * 1.2
          const left = shape.align === 'end' ? shape.x - advance : shape.align === 'middle' ? shape.x - advance / 2 : shape.x
          if (left >= 0 && left + advance <= width && shape.y - size >= 0 && shape.y + size / 2 <= height) continue
        }
        samples.push({ child, shape })
      }
      if (samples.length === 0) return

      const ns = 'http://www.w3.org/2000/svg'
      const svg = doc.createElementNS(ns, 'svg')
      svg.setAttribute('aria-hidden', 'true')
      svg.setAttribute('data-iui-drawing-measure', '1')
      svg.style.cssText = 'position:fixed;inset:0 auto auto 0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none'
      for (const sample of samples) {
        const { child, shape } = sample
        const element = doc.createElementNS(ns, DRAWING_TAGS[child.type])
        if (child.type === 'path') element.setAttribute('d', shape.d)
        else {
          element.setAttribute('x', shape.x)
          element.setAttribute('y', shape.y)
          element.setAttribute('text-anchor', shape.align ?? 'start')
          element.style.fontFamily = SANS
          element.style.fontSize = `${shape.size ?? 13}px`
          element.textContent = shape.text
        }
        sample.element = element
        svg.appendChild(element)
      }
      doc.body.appendChild(svg)
      try {
        for (const { child, element } of samples) {
          let bounds = null
          try {
            const { x, y, width: w, height: h } = element.getBBox()
            const measured = [x, y, x + w, y + h]
            if ((w > 0 || h > 0) && measured.every(Number.isFinite)) bounds = measured
          } catch {
            // SVG bounds may be unavailable in non-browser previews.
          }
          drawingMeasuredBounds.set(child, bounds)
        }
      } finally {
        svg.remove()
      }
    }

    function fitDrawingFrame(children, width, height) {
      const frame = { x: 0, y: 0, right: width, bottom: height }
      // Fit modest overhangs across every view. A stray distant coordinate should not shrink the scene.
      const extraX = width / 4
      const extraY = height / 4
      let contentTop = Infinity
      let contentBottom = -Infinity
      let canCompact = true
      for (const child of children) {
        if (child.type === 'repeat') canCompact = false
        if (!Object.hasOwn(DRAWING_TAGS, child.type)) continue
        const shape = getDrawingShapePlan(child).props
        if (shape == null) {
          canCompact = false
          continue
        }
        let bounds
        if (child.type === 'rect') bounds = [shape.x, shape.y, shape.x + shape.width, shape.y + shape.height]
        else if (child.type === 'circle') bounds = [shape.cx - shape.r, shape.cy - shape.r, shape.cx + shape.r, shape.cy + shape.r]
        else if (child.type === 'line') bounds = [Math.min(shape.x1, shape.x2), Math.min(shape.y1, shape.y2), Math.max(shape.x1, shape.x2), Math.max(shape.y1, shape.y2)]
        else bounds = drawingMeasuredBounds.get(child)
        if (bounds == null) {
          if (child.type === 'label') {
            const size = shape.size ?? 13
            contentTop = Math.min(contentTop, shape.y - size * 1.25)
            contentBottom = Math.max(contentBottom, shape.y + size / 2)
          } else canCompact = false
          continue
        }
        const [left, top, right, bottom] = bounds
        if (left < -extraX || top < -extraY || right > width + extraX || bottom > height + extraY) {
          canCompact = false
          continue
        }
        const inset = Math.ceil((shape.strokeWidth ?? 1.5) / 2)
        contentTop = Math.min(contentTop, top - inset)
        contentBottom = Math.max(contentBottom, bottom + inset)
        if (left < 0) frame.x = Math.min(frame.x, left - inset)
        if (top < 0) frame.y = Math.min(frame.y, top - inset)
        if (right > width) frame.right = Math.max(frame.right, right + inset)
        if (bottom > height) frame.bottom = Math.max(frame.bottom, bottom + inset)
      }
      // Preserve the displayed width and scale when removing a verified empty edge.
      frame.layoutHeight = frame.bottom - frame.y
      if (canCompact && contentBottom >= contentTop) {
        const padding = Math.max(8, Math.min(20, Math.ceil(height * 0.06)))
        const threshold = Math.max(24, height / 4)
        if (contentTop - frame.y > threshold) frame.y = Math.floor(contentTop - padding)
        if (frame.bottom - contentBottom > threshold) frame.bottom = Math.ceil(contentBottom + padding)
      }
      return frame
    }

    // A local coordinate edit, using SVG space even after responsive scaling or zoom.
    function MovablePoint({ mark, name, path, width, height, updateState }) {
      const drag = React.useRef(null)
      const handle = React.useRef(null)
      // Chromium can start a history swipe on SVG descendants despite touch-action.
      // Cancel native panning only over this handle. The rest of the message still scrolls.
      React.useLayoutEffect(() => {
        const node = handle.current
        if (!node) return
        const start = event => { if (event.cancelable && event.touches.length === 1) event.preventDefault() }
        node.addEventListener('touchstart', start, { passive: false })
        return () => node.removeEventListener('touchstart', start)
      }, [])
      const { cx, cy, r } = mark.props
      const write = (x, y) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return
        const clamp = (n, max) => Math.min(max, Math.max(0, Math.round(n)))
        updateState(path, [clamp(x, width), clamp(y, height)])
      }
      const locate = event => {
        const svg = event.currentTarget.ownerSVGElement
        const matrix = svg?.getScreenCTM()
        if (!matrix) return null
        const p = svg.createSVGPoint()
        p.x = event.clientX
        p.y = event.clientY
        return p.matrixTransform(matrix.inverse())
      }
      const move = event => {
        const start = drag.current
        if (start?.id !== event.pointerId) return
        const p = locate(event)
        if (p) write(p.x + start.dx, p.y + start.dy)
      }
      const stop = event => {
        if (drag.current?.id === event.pointerId) drag.current = null
      }
      return h('g', {
        ref: handle, className: 'miopiik-point', tabIndex: 0, role: 'group',
        'data-iui-point': path, 'aria-roledescription': '可移动点',
        'aria-label': name + '，坐标 ' + cx + '，' + cy + '，方向键移动，Shift 加速',
        onPointerDown(event) {
          if (event.button !== 0 || event.isPrimary === false || drag.current) return
          const p = locate(event)
          if (!p) return
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { id: event.pointerId, dx: cx - p.x, dy: cy - p.y }
          event.currentTarget.focus({ preventScroll: true })
        },
        onPointerMove: move,
        onPointerUp(event) { move(event); stop(event) },
        onLostPointerCapture: stop,
        onPointerCancel: stop,
        onKeyDown(event) {
          if (event.altKey || event.ctrlKey || event.metaKey) return
          const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
          if (!Array.isArray(delta)) return
          event.preventDefault()
          const step = event.shiftKey ? 10 : 1
          write(cx + delta[0] * step, cy + delta[1] * step)
        },
      }, mark, h('circle', { cx, cy, r: Math.max(12, r + 3), fill: 'transparent', stroke: 'currentColor', strokeDasharray: '3 3', strokeOpacity: 0.55 }))
    }

    function renderDrawingShape(child, key, { resolve, scope, visible, streaming, frame, viewport, updateState }) {
      if (!Object.hasOwn(DRAWING_TAGS, child.type) || !visible(child)) return null
      const plan = streaming === true ? null : getDrawingShapePlan(child)
      const props = plan?.props !== undefined ? plan.props : IUI_AST.drawingProps(child.type, child.props, resolve, (attribute) => {
        const expression = child.geometryExpressions?.[attribute]
        if (expression === undefined) return undefined
        const result = IUI_EXPR.evaluateExpr(expression, scope)
        return result.ok ? result.value : null
      })
      if (props === null) return null
      const { fill, stroke, strokeWidth, text, size, align, ...geometry } = props
      if (child.type === 'label') {
        const fontSize = size ?? 13
        let textAnchor = align ?? 'start'
        const x = geometry.x
        if (frame !== null && x >= frame.x && x <= frame.right && textAnchor !== 'middle') {
          // Keep near-edge labels readable using a conservative advance estimate.
          const advance = [...text].reduce((width, char) => width + (char.charCodeAt(0) < 128 ? 0.62 : 1), 0) * fontSize
          if (textAnchor === 'start' && x + advance > frame.right && x - advance >= frame.x) textAnchor = 'end'
          else if (textAnchor === 'end' && x - advance < frame.x && x + advance <= frame.right) textAnchor = 'start'
        }
        return h('text', {
          key, ...geometry, fill: DRAWING_COLORS[fill ?? 'text'], fontSize, fontFamily: SANS, textAnchor,
          'data-iui-label-slot': frame === null ? undefined : JSON.stringify([geometry.x, geometry.y, align ?? 'start']),
        }, text)
      }
      const outline = child.type === 'rect' || child.type === 'circle' ? 'border' : 'accent'
      const strokeColor = stroke ?? (fill === undefined || fill === 'none' ? outline : 'none')
      // An anchored mark must stay attached to the line or path that shares its point.
      const animated = plan?.animated && child.props.at === undefined
      const mark = h(DRAWING_TAGS[child.type], {
        key,
        ...geometry,
        className: animated ? 'miopiik-shape-motion' : undefined,
        fill: DRAWING_COLORS[fill ?? 'none'],
        stroke: DRAWING_COLORS[strokeColor],
        strokeWidth: strokeWidth ?? 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      })
      if (child.type !== 'circle' || !child.props.drag || streaming === true) return mark
      return h(MovablePoint, { key, mark, name: child.props.drag, path: IUI_AST.readBinding(child.props.at).key,
        width: viewport.width, height: viewport.height, updateState })
    }

    function renderDrawingElements(entries, context, resolveDataset) {
      const shapes = []
      const viewLabels = new Set()
      const sharedLabels = new Map()
      const addShape = (shape, view) => {
        if (shape === null) return
        const slot = shape.props['data-iui-label-slot']
        if (slot !== undefined) {
          if (view) viewLabels.add(slot)
          else sharedLabels.set(shapes.length, slot)
        }
        shapes.push(shape)
      }
      const limit = IUI_AST.LIMITS.drawingShapes
      // Reserve room for ordinary marks even if a repeat appears earlier in the drawing.
      let remaining = limit - entries.filter(({ child }) => Object.hasOwn(DRAWING_TAGS, child.type)).length
      let error
      for (const { child, key, view } of entries) {
        if (child.type !== 'repeat') {
          addShape(renderDrawingShape(child, key, context), view)
          continue
        }
        if (!context.visible(child)) continue
        const items = resolveDataset(child, child.props.items)
        if (!Array.isArray(items)) {
          error ??= '图形数据暂不可用。'
          continue
        }
        const count = items.length * child.children.length
        if (count > remaining) {
          error ??= `同一绘图最多 ${limit} 个图元。`
          continue
        }
        remaining -= count
        for (const [index, item] of items.entries()) {
          const scope = { ...context.scope, data: { ...context.scope.data, item, index } }
          const resolve = (value) => IUI_AST.resolveValue(value, scope)
          const shapeContext = { ...context, resolve, scope, visible: (mark) => isItemVisible(mark, resolve, scope) }
          for (const [order, mark] of child.children.entries()) {
            addShape(renderDrawingShape(mark, `${key}-${index}-${order}`, shapeContext), view)
          }
        }
      }
      const visibleShapes = viewLabels.size === 0 ? shapes : shapes.filter((_, index) => !viewLabels.has(sharedLabels.get(index)))
      return { shapes: visibleShapes, error }
    }

    const drawingFontMetrics = new Map()
    let drawingCanvas

    function drawingLabelBounds({ x, y, children, fontSize, textAnchor }, weight, family) {
      const key = JSON.stringify([children, fontSize, weight, family])
      let metrics = drawingFontMetrics.get(key)
      if (metrics === undefined) {
        drawingCanvas ??= globalThis.document?.createElement('canvas').getContext('2d')
        if (drawingCanvas == null) return null
        drawingCanvas.font = `${weight} ${fontSize}px ${family}`
        drawingCanvas.textAlign = 'left'
        drawingCanvas.textBaseline = 'alphabetic'
        const { width, actualBoundingBoxLeft, actualBoundingBoxRight, actualBoundingBoxAscent, actualBoundingBoxDescent,
          fontBoundingBoxAscent, fontBoundingBoxDescent } = drawingCanvas.measureText(children)
        if (!Number.isFinite(width) || width <= 0) return null
        metrics = {
          width, left: Math.min(0, -actualBoundingBoxLeft || 0), right: Math.max(width, actualBoundingBoxRight || 0),
          ascent: Math.max(actualBoundingBoxAscent || 0, fontBoundingBoxAscent || fontSize * .9),
          descent: Math.max(actualBoundingBoxDescent || 0, fontBoundingBoxDescent || fontSize * .25),
        }
        if (drawingFontMetrics.size >= 256) drawingFontMetrics.clear()
        drawingFontMetrics.set(key, metrics)
      }
      const start = x - metrics.width * (textAnchor === 'middle' ? .5 : textAnchor === 'end' ? 1 : 0)
      return { left: start + metrics.left, top: y - metrics.ascent, right: start + metrics.right, bottom: y + metrics.descent, size: fontSize }
    }

    function fitDrawingLabels(shapes, frame, weight) {
      const indices = []
      for (const [index, shape] of shapes.entries()) if (shape.type === 'text') indices.push(index)
      if (indices.length < 2) return shapes
      const boxes = []
      const fitted = []
      // Canvas 无法解析 var()。测量与 SVG 同用宿主字体，切换字体时不复用旧字宽。
      const body = globalThis.document?.body
      const family = (body && globalThis.getComputedStyle?.(body).getPropertyValue('--dsw-font-family').trim()) || SANS_FALLBACK
      for (const index of indices) {
        const bounds = drawingLabelBounds(shapes[index].props, weight, family)
        if (bounds === null) continue
        boxes.push(bounds)
        fitted.push(index)
      }
      const shifts = DRAWING_LABEL_LAYOUT.placeDrawingLabels(boxes, frame)
      for (const [index, dy] of shifts.entries()) {
        if (dy === 0) continue
        const position = fitted[index]
        const { key, props } = shapes[position]
        shapes[position] = h('text', { ...props, key, y: props.y + dy })
      }
      return shapes
    }

    const DRAWING_READABLE_FONT = 11
    const DRAWING_ZOOM_FONT = 12

    function smallestDrawingLabel(primitives) {
      let size = Infinity
      for (const part of primitives ?? []) {
        if (part.type === 'repeat') size = Math.min(size, smallestDrawingLabel(part.children))
        if (part.type !== 'label') continue
        // A label whose size is computed can use the full supported range.
        const authored = part.props.size
        size = Math.min(size, authored === undefined ? 13 : Number.isFinite(authored) ? authored : 8)
      }
      return size
    }

    function IuiDrawingViewport({ width, height, shapes, label, x, y, describedBy, fluid, adaptive, streaming, zoomFont }) {
      const viewportRef = React.useRef(null)
      const zoomRef = React.useRef(null)
      const viewportId = React.useId()
      const [availableWidth, updateWidth] = React.useState(0)
      const [enlarged, setEnlarged] = React.useState(false)
      const measureLabels = adaptive && streaming !== true && Number.isFinite(zoomFont)
      React.useLayoutEffect(() => {
        const viewport = viewportRef.current
        if (!measureLabels || viewport === null) return
        const measure = () => {
          const next = viewportRef.current?.clientWidth
          if (next > 0) updateWidth(next)
        }
        measure()
        if (typeof ResizeObserver === 'undefined') return
        const observer = new ResizeObserver(measure)
        observer.observe(viewport)
        return () => observer.disconnect()
      }, [measureLabels])

      const visibleFont = shapes.reduce((minimum, shape) => shape.type === 'text' ? Math.min(minimum, shape.props.fontSize) : minimum, Infinity)
      const collapsedWidth = fluid ? availableWidth : Math.min(availableWidth, width)
      const canEnlarge = measureLabels && collapsedWidth > 0 && visibleFont * collapsedWidth < DRAWING_READABLE_FONT * width
      const expanded = enlarged && measureLabels
      const expandedWidth = expanded ? Math.max(availableWidth, Math.ceil(width * DRAWING_ZOOM_FONT / zoomFont)) : undefined
      const collapse = () => {
        setEnlarged(false)
        const viewport = viewportRef.current
        if (viewport !== null) {
          viewport.scrollLeft = 0
          viewport.scrollTop = 0
        }
      }

      return h('div', { className: 'miopiik-drawing-surface' },
        canEnlarge || expanded ? h('div', { className: 'miopiik-drawing-tools' },
          expandedWidth > availableWidth + 1 ? h('span', { className: 'miopiik-control-label' }, '可横向滚动') : null,
          h('button', {
            ref: zoomRef, type: 'button', className: 'miopiik-ctl miopiik-choice', 'data-iui-drawing-zoom': '1',
            'aria-controls': viewportId, 'aria-expanded': String(expanded),
            onClick: expanded ? collapse : () => setEnlarged(true),
          }, expanded ? '恢复原比例' : '放大图解'),
        ) : null,
        h('div', {
          ref: viewportRef, id: viewportId, className: 'miopiik-drawing-viewport', 'data-iui-drawing-viewport': '1',
          'data-iui-drawing-expanded': expanded ? '1' : undefined,
          role: expanded ? 'region' : undefined, 'aria-label': expanded ? label : undefined, tabIndex: expanded ? 0 : undefined,
          onKeyDown: expanded ? (event) => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            collapse()
            zoomRef.current?.focus()
          } : undefined,
        }, h('div', { style: expanded ? { width: expandedWidth } : undefined },
          svgCanvas(width, height, shapes, label, { drawing: true, fluid: fluid || expanded, x, y, describedBy }),
        )),
      )
    }

    function useIuiViewSelection({ item, resolve, visible, updateState, streaming }) {
      const [choice, choose] = React.useState(null)
      const binding = IUI_AST.readBinding(item.props.bind)
      const bound = binding.scope === 'state'
      const current = bound ? resolve(item.props.bind) : choice
      const options = []
      let hasViews = false
      for (const [index, child] of item.children.entries()) {
        if (child.type !== 'view') continue
        hasViews = true
        if (!visible(child)) continue
        const props = IUI_AST.drawingProps('view', child.props, resolve)
        if (props !== null) options.push({ index, ...props, value: bound ? child.props.value : index })
      }
      const active = options.find(({ value }) => sameValue(value, current))
        ?? (item.hasConditionalDerives ? undefined : options[0])
      const select = (option) => {
        if (streaming === true) return
        if (bound) updateState(binding.key, option.value)
        else choose(option.value)
      }
      return { options, hasViews, active, select }
    }

    function IuiDrawing({ item, resolve, resolveDataset, scope, visible, updateState, streaming, adaptive, weight }) {
      const { options, hasViews, active: selected, select } = useIuiViewSelection({ item, resolve, visible, updateState, streaming })
      const captionId = React.useId()
      const weightStyle = weight === undefined ? {} : WEIGHT_STYLE[weight]
      const viewport = IUI_AST.drawingProps('drawing', item.props, resolve)
      const widthHint = viewport?.width
      const heightHint = viewport?.height
      const primitives = React.useMemo(() => {
        if (!adaptive || streaming === true || widthHint === undefined) return null
        return item.children.flatMap((part) => part.type === 'view' ? part.children : [part])
      }, [adaptive, item.children, streaming, widthHint])
      const zoomFont = React.useMemo(() => smallestDrawingLabel(primitives), [primitives])
      const [measured, updateMeasured] = React.useState(null)
      const baseFrame = React.useMemo(() => {
        if (!adaptive || widthHint === undefined) return null
        if (primitives === null) return { x: 0, y: 0, right: widthHint, bottom: heightHint }
        return fitDrawingFrame(primitives, widthHint, heightHint)
      }, [adaptive, widthHint, heightHint, primitives])
      React.useLayoutEffect(() => {
        if (primitives === null) return
        measureDrawingBounds(primitives, widthHint, heightHint)
        const next = fitDrawingFrame(primitives, widthHint, heightHint)
        if (next.x === baseFrame.x && next.y === baseFrame.y && next.right === baseFrame.right
          && next.bottom === baseFrame.bottom && next.layoutHeight === baseFrame.layoutHeight) return
        updateMeasured({ baseFrame, frame: next })
      }, [primitives, widthHint, heightHint, baseFrame])
      const frame = measured?.baseFrame === baseFrame ? measured.frame : baseFrame
      if (viewport === null) return h('div', { 'data-iui-drawing-invalid': '1', 'data-iui-weight': weight, style: { color: C.muted, ...weightStyle } }, '示意图暂不可用')

      const caption = selected?.caption
      const shapeContext = { resolve, scope, visible, streaming, frame, viewport, updateState }
      const entries = item.children.flatMap((child, index) => {
        if (child.type !== 'view') return { child, key: String(index) }
        if (selected?.index !== index) return []
        return child.children.map((mark, order) => ({ child: mark, key: `${index}-${order}`, view: true }))
      })
      const { shapes, error } = renderDrawingElements(entries, shapeContext, resolveDataset)
      if (frame !== null && streaming !== true) fitDrawingLabels(shapes, frame, weightStyle.fontWeight ?? 400)
      const repeatNotice = streaming !== true && error !== undefined ? h('div', {
        role: 'status', 'data-iui-drawing-repeat-error': '1', style: { color: C.muted, fontSize: 12 },
      }, error) : null

      const graphLabel = selected === undefined ? viewport.label : `${viewport.label} · ${selected.label}`
      const width = frame === null ? viewport.width : frame.right - frame.x
      const height = frame === null ? viewport.height : frame.bottom - frame.y
      const aspect = width / (frame?.layoutHeight ?? height)
      // ViewBox dimensions describe geometry. A wide drawing can grow with its column.
      const fluid = adaptive && aspect >= 1.5
      const visualWidth = fluid ? Math.max(width, Math.round(aspect * 340)) : width
      const graph = shapes.length === 0
        ? h('div', { 'data-iui-drawing-invalid': '1', style: { color: C.muted } }, graphLabel)
        : h(IuiDrawingViewport, { width, height, shapes, label: graphLabel, x: frame?.x, y: frame?.y,
          describedBy: caption === undefined ? undefined : captionId, fluid, adaptive, streaming, zoomFont })
      const layout = { minWidth: 0, maxWidth: '100%', ...weightStyle }
      const visualLayout = { width: visualWidth, margin: '0 auto' }
      if (!hasViews) return h('div', { 'data-iui-weight': weight, style: fluid ? { ...layout, ...visualLayout } : layout }, graph, repeatNotice)
      return h('figure', {
        'data-iui-drawing-comparison': '1',
        'data-iui-weight': weight,
        style: { ...layout, ...visualLayout, display: 'flex', flexDirection: 'column', gap: 6 },
      },
      options.length > 1 ? h('div', { className: 'miopiik-choices miopiik-choice-set', role: 'group', 'aria-label': `对照视图：${viewport.label}` },
        ...options.map((option) => {
          const active = option.index === selected?.index
          return h('button', {
            key: option.index,
            type: 'button',
            className: 'miopiik-ctl miopiik-choice',
            'data-iui-drawing-option': String(option.index),
            'aria-pressed': active,
            disabled: streaming === true,
            onClick: () => select(option),
          }, option.label)
        })) : null,
      graph, repeatNotice,
      options.some((option) => option.caption !== undefined) ? h('figcaption', {
        id: captionId,
        'data-iui-drawing-caption': '1',
        'aria-live': 'polite',
        style: { fontSize: 12, lineHeight: '18px', color: C.muted },
      }, caption) : null)
    }

    function IuiViews({ item, render, resolve, visible, updateState, streaming, weight }) {
      const id = React.useId()
      const { options, active, select } = useIuiViewSelection({ item, resolve, visible, updateState, streaming })
      if (options.length === 0) return null
      const title = resolve(item.props.label)
      const useTabs = options.length > 1 || item.hasConditionalDerives
      const focusOnKey = (event, index) => {
        if (streaming === true || !['Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
          : (index + (event.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length
        event.preventDefault()
        select(options[next])
        event.currentTarget.parentElement?.querySelectorAll('[role="tab"]')[next]?.focus()
      }
      return h('div', {
        'data-iui-views': '1', 'data-iui-weight': weight,
        style: { display: 'flex', flexDirection: 'column', minWidth: 0, gap: 9, ...WEIGHT_STYLE[weight] },
      },
      (() => {
        if (!useTabs) return null
        const Tabs = IUI_UI?.SegmentedTabs
        if (Tabs && active !== undefined) {
          return h(Tabs, {
            items: options.map((option) => ({
              value: String(option.index),
              label: option.label,
              id: `${id}-tab-${option.index}`,
              panelId: `${id}-panel-${option.index}`,
            })),
            value: String(active.index),
            onChange: (value) => {
              const option = options.find((candidate) => String(candidate.index) === value)
              if (option !== undefined) select(option)
            },
            label: typeof title === 'string' ? title : '对照视图',
            size: 'sm',
          })
        }
        return h('div', {
          className: 'miopiik-choices miopiik-choice-set', role: 'tablist', 'aria-label': typeof title === 'string' ? title : '对照视图',
        }, ...options.map((option, index) => {
          const selected = option === active
          return h('button', {
            key: option.index, id: `${id}-tab-${option.index}`, type: 'button', role: 'tab',
            'aria-selected': selected, 'aria-controls': `${id}-panel-${option.index}`,
            tabIndex: selected || (active === undefined && index === 0) ? 0 : -1,
            disabled: streaming === true, className: 'miopiik-ctl miopiik-choice',
            onClick: () => select(option), onKeyDown: (event) => focusOnKey(event, index),
          }, option.label)
        }))
      })(),
      active === undefined ? renderIuiNotice('选择一个情景查看对应结果。') : null,
      ...options.map((option) => {
        const selected = option === active
        return h('section', {
          key: option.index, id: `${id}-panel-${option.index}`, role: useTabs ? 'tabpanel' : undefined,
          className: streaming === true ? undefined : 'miopiik-enter',
          'aria-labelledby': useTabs ? `${id}-tab-${option.index}` : undefined,
          'aria-label': useTabs ? undefined : option.label, tabIndex: useTabs && selected ? 0 : undefined,
          hidden: !selected, style: { display: selected ? 'flex' : 'none', flexDirection: 'column', minWidth: 0, gap: 7 },
        },
        ...(selected ? item.children[option.index].children.map((child, index) => render(child, `${option.index}-${index}`)) : []),
        selected && option.caption !== undefined ? h('div', { style: { color: C.muted, fontSize: 12, lineHeight: '18px' } }, option.caption) : null)
      }),
      )
    }

    /**
     * MIO-60：metric.delta 不再按符号猜好坏（负值未必坏、正值未必好）。
     * 颜色只跟随 metric.tone 的显式业务语义；没有 tone 时保持中性色。
     * 同时给读屏一句语义文本，避免颜色成为唯一通道。
     */
    const DELTA_TONE_TEXT = {
      neutral: '中性',
      success: '良好',
      warning: '需注意',
      danger: '异常',
      info: '提示',
      accent: '提示',
    }

    /** 图表可访问摘要：读屏用户拿到的应是数据本身，而不只是"一张图"。 */
    function chartSummary(rows, kind, xUnit, yUnit) {
      const kindName = { bar: '柱状图', line: '折线图', donut: '占比图' }[kind] ?? '图表'
      const parts = rows.slice(0, 8).map(([label, value]) => `${label}${xUnit} ${value}${yUnit}`)
      const suffix = rows.length > 8 ? `，等共 ${rows.length} 项` : ''
      return `${kindName}：${parts.join('，')}${suffix}`
    }

    const chartNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })

    function formatChartValue(value) {
      const magnitude = Math.abs(value)
      return magnitude > 0 && (magnitude < 0.01 || magnitude >= 1e9) ? value.toExponential(2) : chartNumber.format(value)
    }

    /**
     * MIO-61 溢出回归：chartMatrix 允许任意有限数，两个 1e308 直接相加会溢出成 Infinity。
     * 与折线图 prepareLineChart 一致，先按 |最大值| 归一化再比较/求和；归一化后的值落在
     * [-1,1]，最多 60 项，min/max/span/total 不会变成 Infinity/NaN。
     */
    function chartMagnitude(values) {
      return Math.max(0, ...values.map((value) => Math.abs(value))) || 1
    }

    function chartUnitHeader(base, unit) {
      return unit === undefined || unit === null || unit === '' ? base : `${base}（${unit}）`
    }

    /** phase2：与图形同源的按需数据表。默认收起；展开后是有 caption 的语义 <table>。 */
    function chartDataTable(caption, columns, rows) {
      return h(
        'details',
        { 'data-iui-chart-details': '1', style: { width: '100%', fontSize: 11, color: C.muted } },
        h('summary', { 'data-iui-chart-data-toggle': '1', style: { cursor: 'pointer', lineHeight: '18px' } }, '查看数据'),
        h(
          'table',
          {
            'data-iui-chart-data': '1',
            'aria-label': caption,
            style: { width: '100%', borderCollapse: 'collapse', marginBlockStart: 4, fontVariantNumeric: 'tabular-nums' },
          },
          h('caption', { style: { textAlign: 'start', paddingBlockEnd: 3, color: C.muted } }, caption),
          h('thead', null, h('tr', null, ...columns.map((column, columnIndex) => h('th', {
            key: `col-${columnIndex}`,
            scope: 'col',
            style: { textAlign: 'start', fontWeight: 600, padding: '2px 8px 2px 0', borderBlockEnd: `1px solid ${C.border}`, whiteSpace: 'nowrap' },
          }, column)))),
          h('tbody', null, ...rows.map((row, rowIndex) => h('tr', {
            key: `row-${rowIndex}`,
            'data-iui-chart-data-row': String(rowIndex),
          }, ...row.map((cell, cellIndex) => h('td', {
            key: `cell-${cellIndex}`,
            style: { padding: '2px 8px 2px 0', color: C.text },
          }, String(cell)))))),
        ),
      )
    }

    function prepareIntervalChart(series, domain) {
      const chart = IUI_AST.chartIntervals(series, domain)
      if (chart === null) return null
      const lanes = chart.lanes.map(({ label, intervals }) => {
        const tracks = []
        for (const [index, interval] of intervals.entries()) {
          const track = tracks.find(({ end }) => end <= interval.start)
          const mark = { ...interval, key: JSON.stringify([label, interval.start, interval.end, interval.label, index]) }
          if (track === undefined) tracks.push({ end: interval.end, marks: [mark] })
          else {
            track.end = interval.end
            track.marks.push(mark)
          }
        }
        return { label, tracks }
      })
      return { ...chart, lanes }
    }

    function IuiIntervalChart({ series, domain, label, xUnit, source, fallback, enter, weight, ...timeOptions }) {
      const chart = React.useMemo(() => prepareIntervalChart(series, domain), [series, domain])
      const [selected, select] = React.useState(null)
      const { cursor, inRange, seek, controls, marks } = useChartTime({
        ...timeOptions, min: chart?.min, max: chart?.max, unit: xUnit,
      })
      if (chart === null) return renderIuiNotice(fallback, { 'data-iui-chart-empty': '1' })
      const { min, max, lanes } = chart
      const span = max - min
      const position = (value) => `${(value - min) / span * 100}%`
      let detail = ''
      const renderMark = (lane, mark) => {
        const inspected = selected === mark.key
        const active = inRange && cursor >= mark.start && cursor < mark.end
        const description = `${lane} · ${mark.label} · ${formatChartValue(mark.start)}–${formatChartValue(mark.end)}${xUnit}`
        if (inspected) detail = description
        return h('button', {
          key: mark.key, type: 'button', className: 'miopiik-interval-mark',
          'data-iui-interval-mark': '1', 'data-start': mark.start, 'data-end': mark.end,
          'data-iui-interval-active': active ? '1' : undefined,
          'aria-label': description, 'aria-pressed': inspected, title: description, disabled: timeOptions.streaming === true,
          onClick: () => {
            select(mark.key)
            seek?.(mark.start)
          },
          style: { left: position(mark.start), width: `${(mark.end - mark.start) / span * 100}%`, '--iui-interval-tone': TONE_COLORS[mark.tone ?? 'accent'][1] },
        }, mark.label)
      }
      const rows = lanes.map(({ label: lane, tracks }) => {
        const trackRows = tracks.map(({ marks }, track) => h('div', {
          key: track, className: 'miopiik-interval-track', 'data-iui-interval-track': '1',
        }, ...marks.map((mark) => renderMark(lane, mark))))
        return h('div', { key: lane, className: 'miopiik-interval-row', 'data-iui-interval-lane': lane, role: 'group', 'aria-label': lane },
          h('span', { className: 'miopiik-interval-lane' }, lane),
          h('div', { className: 'miopiik-interval-tracks' }, ...trackRows),
        )
      })
      const weightStyle = weight === undefined ? {} : WEIGHT_STYLE[weight]
      return h('figure', {
        className: enter ? 'miopiik-enter miopiik-chart-frame miopiik-interval' : 'miopiik-chart-frame miopiik-interval',
        'data-iui-chart': 'interval', 'data-iui-weight': weight, 'aria-label': label || '区间图', style: weightStyle,
      },
      label === '' ? null : h('figcaption', { className: 'miopiik-interval-caption' }, label),
      h('div', { className: 'miopiik-interval-plot' },
        h('div', { className: 'miopiik-interval-row miopiik-interval-axis', 'aria-hidden': true },
          h('span', null, xUnit),
          h('div', null, ...[min, min + span / 2, max].map((value, index) => h('span', { key: index }, formatChartValue(value)))),
        ),
        ...rows,
        inRange || marks.length > 0 ? h('div', { className: 'miopiik-interval-guides', 'aria-hidden': true },
          ...marks.map(([time]) => h('span', { key: time, className: 'miopiik-interval-guide', style: { left: position(time) } })),
          inRange ? h('span', { className: 'miopiik-interval-cursor', 'data-iui-chart-cursor': cursor, style: { left: position(cursor) } }) : null,
        ) : null,
      ),
      controls(),
      renderChartTimeMarks(marks, cursor, xUnit, seek, timeOptions.streaming),
      h('div', { 'data-iui-interval-detail': '1', className: 'miopiik-interval-detail', role: 'status' }, detail),
      chartDataTable(
        `区间图数据${xUnit === '' ? '' : `（${xUnit}）`}`,
        ['泳道', '区间', '开始', '结束'],
        lanes.flatMap(({ label: laneLabel, tracks }) => tracks.flatMap(({ marks: laneMarks }) => laneMarks.map((mark) => [
          laneLabel, mark.label, `${mark.start}${xUnit}`, `${mark.end}${xUnit}`,
        ]))),
      ),
      source === '' ? null : h('div', { className: 'miopiik-chart-source' }, `来源：${source}`),
      )
    }

    function renderRangeInput({ min, max, step, value, label, valueText, onChange, onPointerDown, disabled }) {
      const span = max - min
      const ratio = Number.isFinite(span) ? (span > 0 ? (value - min) / span : 0)
        : (value / 2 - min / 2) / (max / 2 - min / 2)
      return h('span', { className: 'miopiik-range', 'data-iui-range-disabled': disabled ? '1' : undefined },
        h('span', { className: 'miopiik-range-track', 'aria-hidden': true },
          h('span', {
            className: 'miopiik-range-fill',
            style: ratio === 0 || ratio === 1 ? { inlineSize: `${ratio * 100}%` } : { '--iui-range-ratio': ratio },
          }),
        ),
        h('input', {
          type: 'range', min, max, step, value, disabled,
          'aria-label': label, 'aria-valuetext': valueText,
          onPointerDown,
          onChange: (event) => {
            const next = Number(event.target.value)
            if (Number.isFinite(next)) onChange(next)
          },
        }),
      )
    }

    function useRangePlayback({ play, min, max, step, value, apply, streaming, activePlayback, sampleKey, statePath }) {
      const [playing, setPlaying] = React.useState(false)
      const currentApply = React.useRef(apply)
      currentApply.current = apply
      const run = React.useRef(null)
      const target = statePath ?? run
      const span = max - min
      const steps = step === 'any' ? Infinity : span / step
      const count = Math.floor(steps + Number.EPSILON * Math.max(1, steps) * 2)
      const discrete = Number.isSafeInteger(count)
      const decimalPlaces = (number) => {
        const [mantissa, exponent = '0'] = String(number).split('e')
        return (mantissa.split('.')[1]?.length ?? 0) - Number(exponent)
      }
      const precision = discrete ? Math.max(0, decimalPlaces(min), decimalPlaces(step)) : 0
      const stepValue = (index) => {
        const next = min + index * step
        return Math.min(max, precision <= 100 ? Number(next.toFixed(precision)) : next)
      }
      const end = discrete ? stepValue(count) : max
      const enabled = play !== undefined && Number.isFinite(span) && end > min

      const stop = () => {
        const session = run.current
        if (session === null) return
        clearTimeout(session.timer)
        session.doc?.removeEventListener('visibilitychange', session.onVisibility)
        run.current = null
        if (activePlayback.current?.session === session) activePlayback.current = null
      }
      const pause = () => {
        if (run.current === null) return
        stop()
        setPlaying(false)
      }
      React.useLayoutEffect(() => {
        setPlaying(false)
        return stop
      }, [play, min, max, step, streaming, sampleKey, target])

      function start() {
        const doc = globalThis.document
        if (!enabled || streaming || doc?.hidden) return
        activePlayback.current?.pause()
        const duration = play * 1000
        const first = value >= end ? min : Math.max(min, value)
        const started = performance.now() - duration * ((first - min) / (end - min))
        const session = { timer: undefined, last: first, doc, onVisibility: () => { if (doc.hidden) pause() } }
        run.current = session
        activePlayback.current = { session, pause, target }
        doc?.addEventListener('visibilitychange', session.onVisibility)
        setPlaying(true)
        if (first !== value) currentApply.current(first)
        const tick = () => {
          if (run.current !== session) return
          if (doc?.hidden) return pause()
          const progress = Math.min(1, (performance.now() - started) / duration)
          const next = progress === 1 ? end : discrete ? stepValue(Math.floor(count * progress)) : min + (end - min) * progress
          if (next !== session.last) {
            session.last = next
            currentApply.current(next)
          }
          if (progress === 1) pause()
          else session.timer = setTimeout(tick, 33)
        }
        session.timer = setTimeout(tick, 33)
      }

      const pauseBeforeSeek = () => {
        const running = activePlayback.current
        if (running?.target === target) running.pause()
      }
      const playbackLabel = playing ? '暂停' : value >= end ? '重播' : '播放'
      return {
        pauseBeforeSeek,
        seek(next) {
          pauseBeforeSeek()
          apply(next)
        },
        button: enabled ? h('button', {
          type: 'button', className: 'miopiik-ctl miopiik-playback', 'data-iui-range-play': '1',
          'data-iui-playing': playing ? '1' : undefined,
          disabled: streaming, onClick: playing ? pause : start,
        }, h('span', { className: 'miopiik-playback-icon', 'aria-hidden': true }), playbackLabel) : null,
      }
    }

    function renderPlaybackRange(button, options) {
      const range = renderRangeInput(options)
      return button === null ? range : h('div', { className: 'miopiik-range-controls' }, button, range)
    }

    function IuiSlider({ min, max, step, value, label, unit, play, apply, streaming, activePlayback, sampleKey, statePath }) {
      const { seek, button, pauseBeforeSeek } = useRangePlayback({ min, max, step, value, play, apply, streaming, activePlayback, sampleKey, statePath })
      return h('div', { 'data-iui-slider': String(value) },
        label === '' ? null : h('span', { className: 'miopiik-control-label' }, label),
        h('span', { className: 'miopiik-range-value' }, `${value}${unit}`),
        renderPlaybackRange(button, {
          min, max, step, value, label: label || '数值', valueText: unit === '' ? undefined : `${value}${unit}`,
          onChange: seek, onPointerDown: pauseBeforeSeek, disabled: streaming,
        }),
      )
    }

    function useChartTime({ min, max, unit, cursor: externalCursor, scrub, onScrub, marks: rawMarks, play, streaming, activePlayback, sampleKey, statePath }) {
      const [localCursor, setLocalCursor] = React.useState(undefined)
      const valid = Number.isFinite(min) && Number.isFinite(max)
      const scrubbable = scrub !== undefined && max > min && Number.isFinite(max - min)
      const candidate = onScrub === undefined ? localCursor : externalCursor
      const value = Math.min(max, Math.max(min, Number.isFinite(candidate) ? candidate : min))
      const cursor = scrubbable && onScrub === undefined ? value : externalCursor
      const { seek, button, pauseBeforeSeek } = useRangePlayback({
        min, max, step: 'any', value, play: scrubbable ? play : undefined, streaming, activePlayback, sampleKey, statePath,
        apply: onScrub ?? setLocalCursor,
      })
      const inRange = valid && Number.isFinite(cursor) && cursor >= min && cursor <= max
      const marks = React.useMemo(
        () => (IUI_AST.chartMarks(rawMarks) ?? []).filter(([time]) => time >= min && time <= max),
        [rawMarks, min, max],
      )
      const position = Number.isFinite(cursor) ? `${formatChartValue(cursor)}${unit}` : '未选择'
      const stage = marks.find(([time]) => time === cursor)?.[1]
      return {
        cursor, inRange, marks,
        seek: valid && (scrubbable || onScrub !== undefined) ? seek : undefined,
        controls({ readout, readoutValue, description } = {}) {
          if (!scrubbable) return null
          return h('div', { 'data-iui-chart-scrub': '1' },
            h('span', { className: 'miopiik-control-label' }, scrub, ' ', h('span', { className: 'miopiik-scrub-position' }, position)),
            readout === undefined ? null : h('output', { className: 'miopiik-range-value', 'aria-live': 'off', 'data-iui-chart-readout': readoutValue }, readout),
            renderPlaybackRange(button, {
              min, max, step: 'any', value, label: scrub, valueText: [position, stage, description].filter(Boolean).join('，'),
              onChange: seek, onPointerDown: pauseBeforeSeek, disabled: streaming,
            }),
          )
        },
      }
    }

    function renderChartTimeMarks(marks, cursor, unit, seek, streaming) {
      if (marks.length === 0) return null
      return h('div', { className: 'miopiik-chart-marks', role: 'group', 'aria-label': '时间标记' },
        ...marks.map(([time, title]) => {
          const timestamp = h('span', { className: 'miopiik-chart-mark-time' }, `${formatChartValue(time)}${unit}`)
          return seek === undefined ? h('span', { key: time, className: 'miopiik-control-label' }, title, ' ', timestamp) : h('button', {
            key: time, type: 'button', className: 'miopiik-ctl miopiik-choice miopiik-chart-mark',
            'data-iui-chart-mark': time, 'aria-current': time === cursor ? 'time' : undefined, disabled: streaming,
            onClick: () => seek(time),
          }, title, ' ', timestamp)
        }),
      )
    }

    const traceDashes = [undefined, '7 4', '2 3', '8 3 2 3']
    const normalizedCharts = new WeakMap()

    function normalizeChart(series, xScale, xUnit) {
      if (!Array.isArray(series)) return { rows: null, traces: null }
      const existing = normalizedCharts.get(series)
      if (existing !== undefined && existing.xScale === xScale && existing.xUnit === xUnit) return existing
      const rows = IUI_AST.chartMatrix(series, xScale, xUnit)
      const traces = rows === null && xScale === 'linear' ? IUI_AST.chartTraces(series, xUnit) : null
      const normalized = { xScale, xUnit, rows, traces }
      normalizedCharts.set(series, normalized)
      return normalized
    }

    function lineValueAt(rows, x) {
      if (x < rows[0][0] || x > rows.at(-1)[0]) return null
      const next = rows.findIndex(([coordinate]) => coordinate > x)
      if (next === -1) return rows.at(-1)[1]
      const [fromX, fromY] = rows[next - 1]
      const [toX, toY] = rows[next]
      if (x === fromX) return fromY
      const span = toX - fromX
      const fraction = Number.isFinite(span) ? (x - fromX) / span : (x / 2 - fromX / 2) / (toX / 2 - fromX / 2)
      return fromY * (1 - fraction) + toY * fraction
    }

    function prepareLineChart(rows, traces, width, linear, xUnit, yUnit) {
      const multiple = traces !== null
      const height = multiple ? 182 : 152
      const top = 22
      const bottom = height - 29
      const values = multiple ? traces.flatMap((trace) => trace.rows.map(([, value]) => value)) : rows.map(([, value]) => value)
      const magnitude = Math.max(...values.map(Math.abs)) || 1
      const scaled = values.map((value) => value / magnitude)
      const min = Math.min(0, ...scaled)
      const max = Math.max(0, ...scaled)
      const y = (value) => bottom - ((value - min) / (max - min || 1)) * (bottom - top)
      const toY = (value) => y(value / magnitude)
      const axisLabels = [min, max].map((value) => formatChartValue(value * magnitude))
      const left = multiple ? Math.min(66, 10 + Math.max(...axisLabels.map((value) => value.length)) * 7) : 9
      const right = Math.max(left, width - 9)
      const domain = multiple
        ? [...new Set(traces.flatMap((trace) => trace.rows.map(([x]) => x)))].sort((a, b) => a - b)
        : rows.map(([x], index) => linear ? x : index)
      const last = domain.length - 1
      const domainMin = domain[0]
      const domainMax = domain[last]
      const xMagnitude = Math.max(Math.abs(domainMin), Math.abs(domainMax)) || 1
      const firstX = domainMin / xMagnitude
      const span = domainMax / xMagnitude - firstX
      const toX = (value) => span === 0 ? width / 2 : left + (value / xMagnitude - firstX) / span * (right - left)
      const intervals = Math.min(last, Math.max(1, Math.floor((right - left) / 96)))
      const ticks = new Set(Array.from({ length: intervals + 1 }, (_, i) => Math.round(i * last / (intervals || 1))))
      if (linear) {
        ticks.clear()
        ticks.add(last)
        if (multiple) ticks.add(0)
        let priorX = toX(domainMax)
        const startX = toX(domainMin)
        for (let index = last - 1; index >= 0; index -= 1) {
          const x = toX(domain[index])
          if (priorX - x < 72 || (multiple && x - startX < 72)) continue
          ticks.add(index)
          priorX = x
        }
      }
      const labelLimit = Math.max(3, Math.min(15, Math.floor(width / (intervals + 1) / 11)))
      const baseline = y(0)
      const parts = []
      const guides = max === min ? [0] : [min, (min + max) / 2, max]
      if (multiple) {
        guides.forEach((value, index) => {
          const guide = y(value)
          parts.push(
            h('line', { key: `guide-${index}`, className: 'miopiik-chart-guide', x1: left, y1: guide, x2: right, y2: guide, strokeWidth: 1 }),
            h('text', { key: `scale-${index}`, x: left - 6, y: guide + 4, textAnchor: 'end', fontSize: 11, fill: C.muted, fontFamily: SANS }, formatChartValue(value * magnitude)),
          )
        })
        if (yUnit !== '') parts.push(h('text', { key: 'unit', x: left, y: 11, fontSize: 10, fill: C.muted, fontFamily: SANS }, yUnit.trim()))
      } else if (max !== min) {
        for (const division of [0, 1, 2, 3]) {
          const guide = y(min + (max - min) * division / 3)
          if (Math.abs(guide - baseline) < 2) continue
          parts.push(h('line', { key: `guide-${division}`, className: 'miopiik-chart-guide', x1: left, y1: guide, x2: right, y2: guide, strokeWidth: 1 }))
        }
      }
      parts.push(h('line', { key: 'axis', className: 'miopiik-chart-guide', x1: left, y1: baseline, x2: right, y2: baseline, stroke: C.border, strokeWidth: 1 }))
      const chartSeries = traces ?? [{ rows }]
      chartSeries.forEach((trace, traceIndex) => {
        const points = trace.rows.map(([x, value], index) => ({ x: toX(linear ? x : index), y: toY(value) }))
        const xy = points.map((point) => `${point.x},${point.y}`).join(' ')
        if (!multiple && span > 0) parts.push(h('polygon', { key: 'area', className: 'miopiik-chart-area', points: `${points[0].x},${baseline} ${xy} ${points.at(-1).x},${baseline}`, fill: 'none' }))
        parts.push(h('polyline', {
          key: `line-${traceIndex}`, points: xy, fill: 'none', stroke: C.brand, strokeWidth: 2,
          strokeDasharray: traceDashes[traceIndex], strokeLinecap: 'round', strokeLinejoin: 'round',
          'data-iui-chart-trace': trace.label, 'data-iui-trace-tone': multiple ? traceIndex : undefined,
          className: multiple ? 'miopiik-trace-stroke' : undefined,
        }))
        if (multiple) return
        points.forEach((point, index) => {
          const [x, value] = rows[index]
          const pointLabel = linear ? `${formatChartValue(x)}${xUnit}` : x
          parts.push(h('circle', { key: `dot-${index}`, cx: point.x, cy: point.y, r: 3, fill: C.brand }, h('title', null, `${pointLabel}：${value}`)))
          if (!ticks.has(index)) return
          const textAnchor = span === 0 ? 'middle' : index === 0 ? 'start' : index === last ? 'end' : 'middle'
          parts.push(h('text', { key: `val-${index}`, x: point.x, y: point.y - 8, fontSize: 11, fill: C.text, fontFamily: SANS, textAnchor }, formatChartValue(value)))
        })
      })
      for (const index of ticks) {
        const x = domain[index]
        const textAnchor = span === 0 ? 'middle' : index === 0 ? 'start' : index === last ? 'end' : 'middle'
        const pointLabel = linear ? `${formatChartValue(x)}${xUnit}` : rows[index][0]
        const chars = [...pointLabel]
        const tick = chars.length > labelLimit ? `${chars.slice(0, labelLimit - 1).join('')}…` : pointLabel
        parts.push(h('text', { key: `lab-${index}`, x: toX(x), y: height - 9, fontSize: 11, fill: C.muted, fontFamily: SANS, textAnchor }, tick))
      }
      return { parts, chartSeries, domainMin, domainMax, toX, toY, height, top, bottom }
    }

    function IuiLineChart({ rows, traces = null, label, xScale, xUnit, yUnit, ...timeOptions }) {
      const containerRef = React.useRef(null)
      const [width, setWidth] = React.useState(360)
      React.useLayoutEffect(() => {
        const container = containerRef.current
        if (container === null) return
        let previousWidth
        const measure = () => {
          const measured = container.clientWidth
          if (measured <= 0 || measured === previousWidth) return
          previousWidth = measured
          setWidth(measured)
        }
        measure()
        if (typeof ResizeObserver === 'undefined') return
        const observer = new ResizeObserver(measure)
        observer.observe(container)
        return () => observer.disconnect()
      }, [])

      const linear = xScale === 'linear'
      const layout = React.useMemo(() => prepareLineChart(rows, traces, width, linear, xUnit, yUnit), [rows, traces, width, linear, xUnit, yUnit])
      const { chartSeries, domainMin, domainMax, parts, toX, toY, height, top, bottom } = layout
      const { cursor, inRange, marks, controls, seek } = useChartTime({ ...timeOptions, min: domainMin, max: domainMax, unit: xUnit })
      const multiple = traces !== null
      const active = linear && inRange
      const cursorParts = marks.map(([time]) => {
        const x = toX(time)
        return h('line', { key: `mark-${time}`, className: 'miopiik-chart-mark-tick', 'aria-hidden': true, x1: x, x2: x, y1: bottom + 1, y2: bottom + 7, strokeWidth: 2 })
      })
      const readings = active ? chartSeries.map((trace) => lineValueAt(trace.rows, cursor)) : []
      if (active) {
        const x = toX(cursor)
        cursorParts.push(h('line', { key: 'cursor', 'data-iui-chart-cursor': cursor, x1: x, x2: x, y1: top, y2: bottom, stroke: C.muted, strokeDasharray: '3 4' }))
        readings.forEach((value, index) => {
          if (value === null) return
          cursorParts.push(h('circle', {
            key: `marker-${index}`, 'data-iui-chart-marker': '1', 'data-iui-trace-tone': multiple ? index : undefined,
            className: multiple ? 'miopiik-chart-marker miopiik-trace-stroke' : 'miopiik-chart-marker',
            cx: x, cy: toY(value), r: 4.5, stroke: C.brand, strokeWidth: 2,
          }))
        })
      }
      const readingText = (value) => value === null ? '—' : `${formatChartValue(value)}${yUnit}`
      const legend = multiple ? h('div', {
        className: 'miopiik-trace-legend', role: 'list', 'aria-label': '曲线', 'data-iui-chart-readout': active ? 'multi' : undefined,
      }, ...traces.map((trace, index) => h('div', {
        key: trace.label, className: 'miopiik-trace-legend-item', role: 'listitem', 'data-iui-trace-tone': index,
      },
      h('span', { className: 'miopiik-trace-label' },
        h('svg', { width: 18, height: 8, 'aria-hidden': true }, h('line', { className: 'miopiik-trace-stroke', x1: 1, y1: 4, x2: 17, y2: 4, strokeWidth: 2, strokeDasharray: traceDashes[index] })),
        h('span', null, trace.label),
      ),
      active ? h('span', { className: 'miopiik-trace-value', 'data-iui-trace-value': trace.label, 'aria-label': readings[index] === null ? '无数据' : undefined }, readings[index] === null ? '—' : formatChartValue(readings[index])) : null,
      ))) : null
      // 数据表逐点保留原数值与单位，图上的短标签可以舍入。
      const chartX = (x) => `${x}${xUnit}`
      const chartY = (value) => `${value}${yUnit}`
      const dataCaption = multiple ? `折线图数据（${traces.map((trace) => trace.label).join('、')}）` : '折线图数据'
      const dataColumns = multiple ? ['系列', '横轴', '数值'] : ['横轴', '数值']
      const dataRows = multiple
        ? traces.flatMap((trace) => trace.rows.map(([x, value]) => [trace.label, chartX(x), chartY(value)]))
        : rows.map(([x, value]) => [chartX(x), chartY(value)])
      const readout = multiple ? undefined : readingText(readings[0] ?? null)
      const description = !active ? '图表未覆盖此时刻' : multiple
        ? traces.map((trace, index) => `${trace.label} ${readings[index] === null ? '无数据' : readingText(readings[index])}`).join('，')
        : readout
      return h('div', { ref: containerRef, style: { width: '100%', minWidth: 0 } },
        svgCanvas(width, height, [...parts, ...cursorParts], label, { fluid: true }),
        controls({ readout, readoutValue: readings[0], description }),
        renderChartTimeMarks(marks, cursor, xUnit, seek, timeOptions.streaming),
        legend,
        chartDataTable(dataCaption, dataColumns, dataRows),
      )
    }

    function renderChart(rows, kind, label, options) {
      if (kind === 'line') return h(IuiLineChart, { rows, label, ...options })
      const values = rows.map((row) => row[1])
      const labels = rows.map((row) => row[0])
      if (kind === 'donut') {
        const size = 124
        const radius = 42
        const thickness = 16
        // 归一化后再求和：两个 1e308 的原始总和是 Infinity，缩放后的总和是 2（各占 50%）。
        const magnitude = chartMagnitude(values)
        const scaled = values.map((value) => value / magnitude)
        const scaledTotal = scaled.reduce((sum, value) => sum + value, 0)
        const rawTotal = values.reduce((sum, value) => sum + value, 0)
        const overflow = !Number.isFinite(rawTotal)
        const reportedTotal = overflow ? scaledTotal : rawTotal
        const shareOf = (index) => Math.round((scaled[index] / scaledTotal) * 1000) / 10
        const palette = [C.brand, C.success, C.warn, C.idle, C.error]
        const legendRow = (index, invalid) => {
          const value = values[index]
          return h(
            'div',
            {
              key: `legend-${index}`,
              role: invalid ? 'listitem' : undefined,
              'data-iui-legend-row': String(index),
              'data-iui-legend-value': String(value),
              style: { display: 'flex', alignItems: 'center', gap: 6 },
            },
            h('span', { style: { width: 8, height: 8, borderRadius: 2, background: invalid ? C.muted : palette[index % palette.length], flex: 'none' } }),
            h('span', { style: { color: C.text } }, labels[index]),
            h('span', { title: String(value), style: { color: C.muted } }, formatChartValue(value)),
            invalid ? null : h('span', { 'data-iui-share': shareOf(index).toFixed(1), style: { color: C.muted } }, `${shareOf(index).toFixed(1)}%`),
          )
        }
        // MIO-61：负值或合计为零时占比没有意义——不画环、不给假百分比，但每个原始数字仍可见。
        const invalidReason = values.some((value) => value < 0) ? 'negative' : scaledTotal <= 0 ? 'zero-total' : null
        if (invalidReason !== null) {
          const notice = invalidReason === 'negative'
            ? '占比不可用：数据含负值，无法按占比呈现。以下保留原始数值。'
            : '占比不可用：合计为 0，无法按占比呈现。以下保留原始数值。'
          return h(
            'div',
            {
              'data-iui-chart-invalid': invalidReason,
              role: 'status',
              style: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11, minWidth: 0 },
            },
            h('div', { 'data-iui-chart-invalid-notice': invalidReason, style: { color: C.muted, lineHeight: '16px' } }, notice),
            h('div', { role: 'list', 'aria-label': '原始数值', style: { display: 'flex', flexDirection: 'column', gap: 4 } },
              ...labels.map((_, index) => legendRow(index, true))),
            // 无效占比的数据表只保留原始数值，没有造出来的占比列。
            chartDataTable(`占比图数据（${invalidReason === 'negative' ? '含负值' : '合计为零'}，仅原始数值）`, ['类别', '数值'], rows),
          )
        }
        const circumference = 2 * Math.PI * radius
        let offset = 0
        const arcs = scaled.map((value, index) => {
          const length = (value / scaledTotal) * circumference
          const arc = h('circle', {
            key: `arc-${index}`,
            'data-iui-arc': String(index),
            cx: size / 2,
            cy: size / 2,
            r: radius,
            fill: 'none',
            stroke: palette[index % palette.length],
            strokeWidth: thickness,
            strokeDasharray: `${Math.max(0, length - 2)} ${circumference}`,
            strokeDashoffset: -offset,
            transform: `rotate(-90 ${size / 2} ${size / 2})`,
            strokeLinecap: 'butt',
          })
          offset += length
          return arc
        })
        return h(
          'div',
          {
            'data-iui-chart-total': String(reportedTotal),
            'data-iui-chart-magnitude': String(magnitude),
            'data-iui-chart-total-overflow': overflow ? '1' : undefined,
            style: { display: 'flex', flexDirection: 'column', gap: 8, width: '100%' },
          },
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' } },
            h('div', { 'data-iui-chart-donut': '1', style: { width: size, flex: 'none' } }, svgCanvas(size, size, arcs, label)),
            h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 } },
              ...labels.map((_, index) => legendRow(index, false)),
            ),
          ),
          chartDataTable('占比图数据', ['类别', '数值', '占比'], rows.map(([itemLabel, value], index) => [itemLabel, value, `${shareOf(index).toFixed(1)}%`])),
        )
      }
      // MIO-61：真实零基线。正值从基线向上生长，负值向下悬挂；全零/全负不再被压成假的 2px 正向柱。
      // 溢出回归：与折线图一致，先按 |最大值| 归一化，再求 min/max/span/零线位置与柱高。
      const chartHeight = 96
      const magnitude = chartMagnitude(values)
      const scaled = values.map((value) => value / magnitude)
      const min = Math.min(0, ...scaled)
      const max = Math.max(0, ...scaled)
      const span = max - min
      const zeroTop = span === 0 ? chartHeight : (max / span) * chartHeight
      const barLength = (value) => span === 0 ? 0 : (Math.abs(value) / span) * chartHeight
      const barSign = (value) => value > 0 ? 'positive' : value < 0 ? 'negative' : 'zero'
      const padTop = scaled.some((value) => value > 0) ? 16 : 4
      const padBottom = scaled.some((value) => value < 0) ? 16 : 4
      const plot = h(
        'div',
        { key: 'plot', 'data-iui-chart-plot': '1', style: { position: 'relative', height: chartHeight, display: 'flex', alignItems: 'stretch', gap: 10 } },
        h('div', {
          key: 'zero',
          'data-iui-chart-zero': '1',
          'aria-hidden': true,
          style: { position: 'absolute', left: 0, right: 0, top: zeroTop, height: 1, background: C.border },
        }),
        ...rows.map((row, index) => {
          const value = values[index]
          const sign = barSign(value)
          const length = barLength(scaled[index])
          const barStyle = sign === 'positive'
            ? { bottom: chartHeight - zeroTop, height: length, borderRadius: '3px 3px 0 0' }
            : sign === 'negative'
              ? { top: zeroTop, height: length, borderRadius: '0 0 3px 3px' }
              : { bottom: chartHeight - zeroTop, height: 0, borderRadius: 0 }
          const labelStyle = sign === 'positive'
            ? { bottom: chartHeight - zeroTop + length + 2 }
            : sign === 'negative'
              ? { top: zeroTop + length + 2 }
              : { bottom: chartHeight - zeroTop + 2 }
          return h(
            'div',
            {
              key: `bar-${index}`,
              'data-iui-bar': String(index),
              'data-iui-bar-sign': sign,
              'data-iui-bar-value': String(value),
              style: { flex: '1 1 0', minWidth: 0, height: '100%', position: 'relative' },
            },
            h('div', {
              'data-iui-bar-label': sign,
              title: String(value),
              style: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 10, color: C.text, lineHeight: '12px', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...labelStyle },
            }, formatChartValue(value)),
            h('div', {
              'data-iui-bar-fill': sign,
              style: { position: 'absolute', left: 0, right: 0, margin: '0 auto', width: '100%', maxWidth: 52, background: C.brand, ...barStyle },
            }),
          )
        }),
      )
      const labelsRow = h(
        'div',
        { key: 'labels', style: { display: 'flex', gap: 10, marginTop: 2 } },
        ...labels.map((label, index) =>
          h(
            'div',
            { key: `lab-${index}`, style: { flex: '1 1 0', minWidth: 0, textAlign: 'center', fontSize: 10, color: C.muted, lineHeight: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
            label,
          ),
        ),
      )
      return h(
        'div',
        {
          'data-iui-chart-bars': '1',
          'data-iui-chart-magnitude': String(magnitude),
          style: { display: 'flex', flexDirection: 'column', width: '100%', paddingTop: padTop, paddingBottom: padBottom, gap: 6 },
        },
        h('div', { role: 'img', 'aria-label': label, style: { display: 'flex', flexDirection: 'column', width: '100%' } }, plot, labelsRow),
        chartDataTable('柱状图数据', ['类别', chartUnitHeader('数值', options?.yUnit)], rows),
      )
    }

    /** when/is 显隐判定：通用 node() 与 diagram 子树共用（diagram 单独处理子树，不能直接复用 node()）。 */
    function isItemVisible(item, resolve, scope) {
      const itemProps = item?.props ?? {}
      if (itemProps.when === undefined) return true
      if (item.conditionExpression !== undefined) {
        const condition = IUI_EXPR.evaluateExpr(item.conditionExpression, scope)
        if (!condition.ok) return false
        return itemProps.is === undefined ? condition.value === true : sameValue(condition.value, resolve(itemProps.is))
      }
      const actual = resolve(itemProps.when)
      return itemProps.is === undefined ? Boolean(actual) : sameValue(actual, resolve(itemProps.is))
    }

    /** 手动密度保留原有边框。自动密度用于间距，外层沿正文流排版。 */
    const DENSITY_STYLE = {
      inline: { gap: 6, border: 'none', borderRadius: 0, padding: 0 },
      compact: { gap: 8, border: `1px solid ${C.border}`, borderRadius: 8, padding: 8 },
      panel: { gap: 10, border: `1px solid ${C.border}`, borderRadius: 12, padding: 12 },
    }

    const DENSITY_CONTROLS = new Set(['segmented', 'toggle', 'slider', 'input'])

    const ROW_INTRINSIC = new Set(['badge', 'icon', 'button', 'toggle', 'segmented', 'details'])
    const ROW_MINIMUM = { drawing: 232, chart: 232, diagram: 232, views: 232, slider: 180, input: 180, card: 160 }

    function rowBasis(item) {
      if (item.type === 'table') return Infinity
      if (ROW_INTRINSIC.has(item.type)) return 0
      const minimum = ROW_MINIMUM[item.type] ?? 112
      const childBasis = Math.max(0, ...item.children.map(rowBasis))
      return Math.max(minimum, childBasis + (item.type === 'card' ? 24 : 0))
    }

    function flowItemStyle(item) {
      const basis = rowBasis(item)
      const visual = item.type === 'drawing' || item.type === 'chart' || item.type === 'diagram'
      const flex = basis === 0 ? '0 1 auto' : `${visual ? 3 : 1} 1 ${Number.isFinite(basis) ? `${basis}px` : '100%'}`
      return { flex, minWidth: 0, maxWidth: '100%' }
    }

    const WEIGHT_STYLE = {
      primary: { fontWeight: 600 },
      secondary: { fontWeight: 500 },
      optional: { fontWeight: 400 },
    }
    const METRIC_FONT_SIZE = { primary: 23, secondary: 18, optional: 16 }

    function weightOf(props) {
      return props !== null && props !== undefined && WEIGHT_STYLE[props.weight] !== undefined ? props.weight : undefined
    }

    /** 把 weight 落到节点自身的根元素：DOM 元素合并 style；组件元素透传 weight，由组件落在自己的根上。 */
    function applyWeight(element, weight) {
      if (element === null || element === undefined || weight === undefined) return element
      const weightStyle = WEIGHT_STYLE[weight]
      if (typeof element.type === 'string') {
        const props = element.props ?? {}
        const extra = { 'data-iui-weight': weight, style: { ...(props.style ?? {}), ...weightStyle } }
        if (typeof React.cloneElement === 'function') return React.cloneElement(element, extra)
        return { ...element, props: { ...props, ...extra } }
      }
      if (typeof React.cloneElement === 'function') return React.cloneElement(element, { weight })
      return { ...element, props: { ...(element.props ?? {}), weight } }
    }

    // Move the original subtree only inside its own sandbox. Its controls,
    // bindings and SVG references stay live, with no parsing or cloning.
    function DiagramArtwork({ element }) {
      const slot = React.useRef(null)
      React.useLayoutEffect(() => {
        const target = slot.current
        if (target?.ownerDocument === element.ownerDocument) target.replaceChildren(element)
      }, [element])
      return h('div', { ref: slot, className: 'miopiik-diagram-art' })
    }

    function IuiDiagram({ item, resolve, resolveText, visible, weight, artwork }) {
      const props = item.props ?? {}
      const str = (value) => (value === undefined || value === null ? '' : String(value))
      const read = (value) => str(resolveText === undefined ? resolve(value) : resolveText(value))
      const kids = Array.isArray(item.children) ? item.children : []
      const lanes = []
      const notes = []
      const edges = []
      const freeNodes = []
      for (const child of kids) {
        if (child.type === 'lane') {
          const laneVisible = visible(child)
          const laneKids = Array.isArray(child.children) ? child.children : []
          const visibleNodes = laneKids
            .filter((laneChild) => laneChild?.type === 'node' && visible(laneChild))
            .map((laneChild) => ({
              ...laneChild,
              props: { ...(laneChild.props ?? {}), label: read(laneChild.props?.label), note: read(laneChild.props?.note) },
            }))
          if (!laneVisible) { freeNodes.push(...visibleNodes); continue }
          if (visibleNodes.length === 0) continue
          lanes.push({ ...child, props: { ...(child.props ?? {}), label: read(child.props?.label) }, children: visibleNodes })
        } else if (child.type === 'node') {
          if (!visible(child)) continue
          freeNodes.push({ ...child, props: { ...(child.props ?? {}), label: read(child.props?.label), note: read(child.props?.note) } })
        } else if (child.type === 'edge') {
          if (!visible(child)) continue
          edges.push({ ...child, props: { ...(child.props ?? {}), label: read(child.props?.label) } })
        } else notes.push(child)
      }
      if (freeNodes.length > 0) lanes.unshift({ props: {}, children: freeNodes })
      const visibleIds = new Set()
      for (const lane of lanes) for (const laneChild of lane.children) {
        const laneId = laneChild.props?.id
        if (typeof laneId === 'string') visibleIds.add(laneId)
      }
      const liveEdges = edges.filter((edge) => visibleIds.has(edge.props?.from) && visibleIds.has(edge.props?.to))
      const laneCount = Math.max(1, lanes.length)
      const PILL = 44
      const ROW_GAP = 28
      const slots = lanes.map((lane) => (Array.isArray(lane.children) ? lane.children.filter((child) => child.type === 'node') : []))
      const illustrated = slots.some(column => column.some(child => artwork?.has(child.id)))
      const nodeMeta = Object.create(null)
      lanes.forEach((lane, li) => {
        slots[li].forEach((node, si) => {
          const id = node.props?.id
          if (typeof id !== 'string') return
          nodeMeta[id] = { lane: li, row: si, laneLength: slots[li].length, label: String(node.props?.label ?? '') }
        })
      })
      const plan = DIAGRAM_GEO.planDiagram(liveEdges, nodeMeta, laneCount)
      const gridColumns = []
      for (let li = 0; li < laneCount; li += 1) {
        gridColumns.push('minmax(100px, 1fr)')
        if (li < laneCount - 1) gridColumns.push(`${plan.channelWidths[li]}px`)
      }
      if (plan.rightGutter > 0) gridColumns.push(`${plan.rightGutter}px`)
      const gridTemplateColumns = gridColumns.join(' ')
      const minWidth = laneCount * 100 + plan.channelWidths.reduce((total, value) => total + value, 0) + plan.rightGutter
      const viewportRef = React.useRef(null)
      const wrapRef = React.useRef(null)
      const gridRef = React.useRef(null)
      const markerId = 'miopiik-arrow-' + React.useId().replace(/[^A-Za-z0-9_-]/gu, '')
      const [geo, setGeo] = React.useState(null)
      const geometryKey = JSON.stringify([
        illustrated,
        lanes.map((lane) => [lane.props.label, lane.children.map(({ props: node }) => [node.id, node.label, node.note])]),
        liveEdges.map(({ props: edge }) => [edge.from, edge.to, edge.label, edge.kind]),
      ])
      React.useLayoutEffect(() => {
        const wrap = wrapRef.current
        const viewport = viewportRef.current
        const grid = gridRef.current
        if (!wrap || !grid || typeof grid.querySelectorAll !== 'function') return
        // Never mistake elements inside artwork (including another diagram)
        // for this grid's own routing anchors.
        const boxes = grid.querySelectorAll(illustrated
          ? ':scope > .miopiik-diagram-stack > [data-iui-diagram-node]'
          : ':scope > [data-iui-diagram-node]')
        const headings = grid.querySelectorAll(':scope > .miopiik-diagram-lane > .miopiik-diagram-lane-title')
        let cancelled = false
        const quantize = (value) => Math.round(value * 2) / 2
        const measure = () => {
          if (cancelled || wrap === null) return
          const wrapRect = wrap.getBoundingClientRect()
          if (wrapRect.width === 0 || wrapRect.height === 0 || grid === null) return
          const gridRect = grid.getBoundingClientRect()
          const anchors = Object.create(null)
          for (const el of boxes) {
            const id = el.getAttribute('data-iui-diagram-node')
            const rect = el.getBoundingClientRect()
            if (id === null) continue
            anchors[id] = {
              cx: rect.left - wrapRect.left + rect.width / 2,
              cy: rect.top - wrapRect.top + rect.height / 2,
              halfW: rect.width / 2,
              halfH: rect.height / 2,
            }
          }
          const titles = [...headings].map((el) => {
            const rect = el.getBoundingClientRect()
            return { left: rect.left - wrapRect.left, right: rect.right - wrapRect.left, top: rect.top - wrapRect.top, bottom: rect.bottom - wrapRect.top }
          })
          const layout = DIAGRAM_GEO.layoutDiagram({
            edges: liveEdges, anchors, titles, nodeMeta, plan,
            width: wrapRect.width, gridBottom: gridRect.bottom - wrapRect.top,
          })
          const overflow = viewport !== null && wrapRect.width > viewport.clientWidth + 1
          const next = { ...layout, width: wrapRect.width, overflow, key: geometryKey }
          next.signature = JSON.stringify({
            w: quantize(wrapRect.width), h: quantize(layout.height), overflow,
            paths: layout.paths.map((path) => [path.edgeIndex, path.d]),
            labels: layout.labels.map((label) => [label.edgeIndex, quantize(label.x), quantize(label.y), label.w, label.h]),
            badges: layout.badges.map((badge) => [badge.edgeIndex, badge.number, quantize(badge.x), quantize(badge.y)]),
            legend: layout.legend.map((item) => [item.number, item.from, item.to, item.label]),
          })
          setGeo((previous) => previous !== null && previous.signature === next.signature && previous.key === next.key ? previous : next)
        }
        measure()
        if (typeof ResizeObserver === 'undefined') return () => { cancelled = true }
        const observer = new ResizeObserver(measure)
        observer.observe(wrap)
        observer.observe(grid)
        if (viewport !== null) observer.observe(viewport)
        for (const el of [...boxes, ...headings]) observer.observe(el)
        wrap.ownerDocument?.fonts?.ready.then(() => { if (!cancelled) measure() }).catch(() => {})
        return () => { cancelled = true; observer.disconnect() }
      }, [geometryKey])
      const currentGeo = geo !== null && geo.key === geometryKey ? geo : null
      const measured = currentGeo !== null
      const svgWidth = measured ? currentGeo.width : 0
      const svgHeight = measured ? currentGeo.height : 0
      const titleText = read(props.title)
      const sourceText = read(props.source)
      const weightStyle = weight !== undefined ? WEIGHT_STYLE[weight] : undefined
      const laneNodes = lanes.flatMap((lane, li) => {
        const gridColumn = String(li * 2 + 1)
        const heading = h('div', {
          key: `lane-title-${li}`, 'data-iui-diagram-lane': String(li), className: 'miopiik-diagram-lane',
          style: { gridColumn, gridRow: '1', minWidth: 0 },
        }, h('div', { className: 'miopiik-diagram-lane-title' }, String(lane.props?.label ?? '')))
        const nodes = slots[li].map((child, si) => {
          const cp = child.props ?? {}
          const art = artwork?.get(child.id)
          const toneColor = (TONE_COLORS[cp.tone] ?? [null, C.text])[1]
          const nodeWeight = weightOf(cp)
          const nodeWeightStyle = nodeWeight === undefined ? undefined : WEIGHT_STYLE[nodeWeight]
          return h('div', {
            key: `lane-${li}-node-${si}`, 'data-iui-diagram-node': String(cp.id ?? ''), 'data-iui-weight': nodeWeightStyle === undefined ? undefined : nodeWeight,
            className: art ? 'miopiik-diagram-node miopiik-illustrated' : 'miopiik-diagram-node',
            style: {
              gridColumn, gridRow: String(si + 2), minHeight: PILL,
              borderStyle: art ? undefined : cp.tone === 'accent' ? 'dashed' : 'solid', borderColor: cp.tone ? toneColor : C.border,
              color: cp.tone ? toneColor : C.text, ...(nodeWeightStyle ?? {}),
            },
          },
            art ? h(DiagramArtwork, { element: art }) : null,
            !art || art.hasAttribute('label') ? h('div', { className: 'miopiik-diagram-node-title' }, String(cp.label ?? '')) : null,
            String(cp.note ?? '') !== '' ? h('div', { className: 'miopiik-diagram-node-note' }, String(cp.note)) : null)
        })
        if (!illustrated) return [heading, ...nodes]
        return [heading, h('div', {
          key: 'stack-' + li, className: 'miopiik-diagram-stack', style: { gridColumn, gridRow: '2' },
        }, ...nodes)]
      })
      return h(
        'div',
        { className: 'miopiik-enter', 'data-iui-diagram': String(lanes.length), 'data-iui-weight': weightStyle === undefined ? undefined : weight, style: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, ...(weightStyle ?? {}) } },
        titleText === '' ? null : h('div', { className: 'miopiik-diagram-title' }, titleText),
        h('div', {
          ref: viewportRef, className: 'miopiik-diagram-scroll',
          'data-iui-diagram-overflow': currentGeo?.overflow === true ? 'true' : undefined,
          tabIndex: currentGeo?.overflow === true ? 0 : undefined,
          role: currentGeo?.overflow === true ? 'region' : undefined,
          'aria-label': currentGeo?.overflow === true ? `${titleText || '关系图'}，可横向滚动` : undefined,
        }, h('div', { ref: wrapRef, style: { position: 'relative', width: '100%', minWidth } },
          h('svg', {
            viewBox: `0 0 ${svgWidth} ${svgHeight}`,
            role: 'img',
            'aria-label': titleText === '' ? `泳道图，${liveEdges.length} 条连线` : `${titleText}，${liveEdges.length} 条连线`,
            style: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none', zIndex: 1 },
          },
            h('defs', { key: 'defs' },
              h('marker', { key: markerId, id: markerId, viewBox: '0 0 7 7', refX: 6.5, refY: 3.5, markerWidth: 7, markerHeight: 7, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' },
                h('path', { d: 'M0,0 L7,3.5 L0,7 z', fill: C.muted }))),
            ...(currentGeo?.paths ?? []).map((path) => h('path', {
              key: `edge-${path.edgeIndex}`, 'data-iui-diagram-edge-index': String(path.edgeIndex),
              d: path.d, fill: 'none', stroke: C.muted, strokeWidth: 1.2,
              markerEnd: `url(#${markerId})`, strokeDasharray: path.dashed ? '4 3' : undefined,
            })),
          ),
          h('div', {
            ref: gridRef,
            style: { position: 'relative', zIndex: 2, display: 'grid', gridTemplateColumns, rowGap: illustrated ? 10 : ROW_GAP, minWidth: 0, alignItems: 'stretch' },
          }, ...laneNodes),
          plan.bottomPad > 0 ? h('div', { key: 'bottom-pad', style: { height: plan.bottomPad } }) : null,
          ...(currentGeo?.labels ?? []).map((label) => h('div', {
            key: `edge-label-${label.edgeIndex}`, 'data-iui-diagram-edge-label': '1', 'data-iui-diagram-edge-index': String(label.edgeIndex),
            className: 'miopiik-diagram-edge-caption',
            style: { position: 'absolute', left: `${label.x}px`, top: `${label.y}px`, width: 'max-content', transform: 'translate(-50%, -50%)', zIndex: 3 },
          }, label.text)),
          ...(currentGeo?.badges ?? []).map((badge) => h('div', {
            key: `edge-badge-${badge.edgeIndex}`, 'data-iui-diagram-edge-badge': String(badge.number), 'data-iui-diagram-edge-index': String(badge.edgeIndex),
            className: 'miopiik-diagram-edge-badge',
            style: { position: 'absolute', left: `${badge.x}px`, top: `${badge.y}px`, transform: 'translate(-50%, -50%)', zIndex: 3 },
          }, String(badge.number))),
        )),
        (currentGeo?.legend?.length ?? 0) > 0 ? h('div', { className: 'miopiik-diagram-legend', 'data-iui-diagram-legend': '1' },
          ...currentGeo.legend.map((item) => h('span', { key: `legend-${item.number}`, 'data-iui-diagram-legend-item': String(item.number) }, `${item.number}. ${item.from} → ${item.to}：${item.label}`))) : null,
        sourceText !== '' ? h('div', { className: 'miopiik-chart-source' }, `来源：${sourceText}`) : null,
        ...notes.map((note, index) => h('div', { key: `note-${index}`, style: { fontSize: 10, color: C.muted } }, read(note.props?.text))),
      )
    }

    const RESERVED_STATE_KEYS = new Set(['__proto__', 'prototype', 'constructor'])
    function isRecordValue(value) {
      return value !== null && typeof value === 'object' && !Array.isArray(value)
    }

    const IUI_FALLBACK_NOTICE = IUI_DOCUMENT.IUI_FALLBACK_NOTICE
    const IUI_RAW_SUMMARY = '查看原始内容'
    const IUI_RAW_COPY_LABEL = '复制原文'
    const diagnosticText = IUI_DOCUMENT.diagnosticText

    function renderIuiNotice(text, props = {}) {
      const available = typeof text === 'string' && text.trim() !== ''
      return h('div', {
        role: 'status',
        style: { color: available ? C.text : C.muted, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
        ...props,
      }, available ? text.slice(0, IUI_AST.LIMITS.text) : IUI_FALLBACK_NOTICE)
    }

    /**
     * 唯一剪贴板通道：只在用户点击后写入，缺失/被拒统一返回 unsupported（不假报成功）。
     * 集中一处是为了让 bundle 的剪贴板调用预算（round3 静态扫描）保持受控。
     */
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

    /**
     * 未配对的 UTF-16 代理项不是可渲染文本（Chromium 序列化含孤立代理项的文本节点会直接崩溃），
     * 统一替换成 U+FFFD；逐字符替换保证长度不变，截断/统计仍按原文计算。
     */
    function sanitizeRawText(value) {
      const text = String(value ?? '')
      let out = ''
      for (let index = 0; index < text.length; index += 1) {
        const code = text.charCodeAt(index)
        if (code >= 0xd800 && code <= 0xdbff) {
          const next = text.charCodeAt(index + 1)
          if (next >= 0xdc00 && next <= 0xdfff) {
            out += text.slice(index, index + 2)
            index += 1
          } else out += '\uFFFD'
        } else if (code >= 0xdc00 && code <= 0xdfff) out += '\uFFFD'
        else out += text[index]
      }
      return out
    }

    /**
     * 不可解析/不可映射内容的原文披露：默认收起，首次展开才挂载正文。
     * 展开后呈现**完整**原文（不截断），只读纯文本 + 手动选择/一键复制；绝不执行、不二次解析。
     * 首次展开前完整原文不进入 DOM，避免每条历史降级块都背着整篇内容。
     */
    function IuiRawSource({ source }) {
      const text = typeof source === 'string' ? source : ''
      // 浏览器边界：未配对代理项一旦进入 DOM 文本节点，Chromium 序列化会 SIGILL；
      // 因此展示与复制的原文都用同一份 U+FFFD 净化结果（成对代理项/emoji 原样保留）。
      const display = sanitizeRawText(text)
      const [expanded, setExpanded] = React.useState(false)
      const [copyState, setCopyState] = React.useState('')
      const open = expanded === true
      const copySource = () => {
        copyTextToClipboard(display).then((state) => setCopyState(state))
      }
      return h('details', {
        key: 'raw',
        'data-iui-raw': '1',
        'data-iui-raw-expanded': open ? '1' : undefined,
        open: open ? true : undefined,
        // 浏览器原生 toggle（点击 summary 或程序化 open）→ 首次展开时挂载完整原文。
        onToggle: () => setExpanded(true),
        style: { marginTop: 6, fontSize: '0.8125em', color: C.muted, lineHeight: '1.5' },
      },
        h('summary', { style: { cursor: 'pointer', color: C.muted } }, IUI_RAW_SUMMARY),
        open
          ? h('div', { key: 'raw-body', style: { marginTop: 6 } },
            h('div', { key: 'raw-hint', 'data-iui-raw-hint': '1', style: { marginBottom: 4 } }, `完整原始内容（共 ${display.length} 个字符）`),
            h(IuiNativeButton, {
              key: 'raw-copy',
              variant: 'outline',
              size: 'sm',
              'data-iui-raw-copy': '1',
              onClick: copySource,
              style: { marginBottom: 6 },
            }, IUI_RAW_COPY_LABEL),
            copyState === ''
              ? null
              : h('span', {
                key: 'raw-copy-status',
                'data-iui-raw-copy-status': copyState,
                'aria-live': 'polite',
                style: { marginLeft: 8, color: copyState === 'ok' ? C.success : C.muted },
              }, copyState === 'ok' ? '已复制' : '当前环境不支持自动复制，请手动选择原文'),
            h('pre', {
              key: 'raw-pre',
              'data-iui-raw-text': '1',
              style: {
                margin: '6px 0 0', padding: 8, maxHeight: 240, overflow: 'auto',
                whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word',
                background: 'rgba(127,127,127,0.10)', border: `1px solid ${C.border}`,
                borderRadius: 6, fontFamily: 'var(--ds-font-family-code, ui-monospace, monospace)', fontSize: '0.95em', color: C.text,
              },
            }, display),
          )
          : null,
      )
    }

    /** 没有原文（空围栏）时不挂披露节点。 */
    function rawSourceNode(source) {
      return typeof source === 'string' && source !== '' ? h(IuiRawSource, { key: 'raw', source }) : null
    }

    function renderIuiFallback({ fallback, format, errors, degraded, streaming, source }) {
      const info = IUI_DOCUMENT.describeIuiFallback({ fallback, format, errors, degraded })
      const rawSummary = info.summary.trim() !== '' ? info.summary : ''
      // 摘要同样走浏览器边界净化：坏字符串不能把渲染进程带走。
      const summary = rawSummary === '' ? '' : sanitizeRawText(rawSummary)
      const props = {
        'data-iui-output': 'invalid',
        'data-iui-format': info.format,
        'data-iui-degraded': String(info.degradedCount),
        'data-iui-diagnostics': info.diagnosticsText,
        'data-iui-streaming': streaming ? '1' : undefined,
      }
      // 流式阶段保持原行为：没有可信兜底文本就不占版面，也不暴露未定型原文。
      if (streaming) {
        if (summary === '') return h('span', { ...props, hidden: true })
        return renderIuiNotice(summary, { ...props, 'data-iui-summary': '1' })
      }
      const notice = summary !== '' ? summary : IUI_FALLBACK_NOTICE
      return h('div', props, [
        h('div', {
          key: 'notice',
          role: 'status',
          'data-iui-summary': '1',
          style: { color: summary !== '' ? C.text : C.muted, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
        }, notice.slice(0, IUI_AST.LIMITS.text)),
        rawSourceNode(source),
      ])
    }

    const prepareIuiDocument = IUI_DOCUMENT.prepareIuiDocument

    /**
     * 数据表的横向滚动容器：真实测量 scrollWidth 后才显示提示与边缘阴影，
     * tabindex=0 让键盘方向键可以直接滚动；未溢出时不留可见提示。
     */
    function IuiTableScroll({ label, wrapper, children }) {
      const viewportRef = React.useRef(null)
      const hintId = React.useId()
      const [overflowing, setOverflowing] = React.useState(false)
      // 无 deps：夹具重渲染或容器尺寸变化时重新观察（setState 只在真假变化时触发，不会循环）。
      React.useEffect(() => {
        const node = viewportRef.current
        if (node === null) return undefined
        const measure = () => {
          const next = node.scrollWidth > node.clientWidth + 1
          setOverflowing((prev) => (prev === next ? prev : next))
        }
        measure()
        if (typeof ResizeObserver !== 'function') return undefined
        const observer = new ResizeObserver(measure)
        observer.observe(node)
        const table = node.querySelector('table')
        if (table !== null) observer.observe(table)
        return () => observer.disconnect()
      })
      const scrollByKey = (event) => {
        const node = event.currentTarget
        if (node === null || node === undefined || node.scrollWidth <= node.clientWidth + 1) return
        const step = Math.max(40, Math.round(node.clientWidth * 0.6))
        const key = event.key
        if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') return
        event.preventDefault()
        if (key === 'ArrowRight') node.scrollLeft = Math.min(node.scrollWidth, node.scrollLeft + step)
        else if (key === 'ArrowLeft') node.scrollLeft = Math.max(0, node.scrollLeft - step)
        else if (key === 'Home') node.scrollLeft = 0
        else node.scrollLeft = node.scrollWidth
      }
      const wrapperClassName = wrapper?.className === undefined || wrapper.className === ''
        ? 'miopiik-table-scroll'
        : `miopiik-table-scroll ${wrapper.className}`
      return h(
        'div',
        {
          ...(wrapper ?? {}),
          ref: viewportRef,
          className: overflowing ? `${wrapperClassName} miopiik-table-scroll-overflow` : wrapperClassName,
          tabIndex: 0,
          role: 'group',
          'aria-label': label,
          'aria-describedby': overflowing ? hintId : undefined,
          'data-iui-table-overflow': overflowing ? '1' : undefined,
          onKeyDown: scrollByKey,
        },
        ...children,
        h('div', { id: hintId, className: 'miopiik-table-hint' }, '左右滑动或按方向键查看全部列'),
      )
    }

    function IuiSheet({ document, streaming }) {
      const { format, degraded, source } = document
      const { checked, sampleKey, density, adaptive, computationOnly } = React.useMemo(
        () => document.prepared ?? prepareIuiDocument(document.doc, streaming),
        [document, streaming],
      )
      const mountedWhileStreaming = React.useRef(streaming === true)
      const enter = !streaming && !mountedWhileStreaming.current
      const activePlayback = React.useRef(null)
      const [editedState, setState] = React.useState(checked.ok ? checked.ast.state : {})
      const state = streaming && checked.ok ? checked.ast.state : editedState
      // Keep disclosure state by position so conditional unmounting preserves it.
      const [openDetails, setOpenDetails] = React.useState(() => new Map())
      React.useLayoutEffect(() => {
        if (streaming) return
        if (checked.ok) setState(checked.ast.state)
        // Reset before paint so the first settled frame uses the final declaration's state.
        setOpenDetails((prev) => (prev.size === 0 ? prev : new Map()))
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [sampleKey, streaming])
      const derived = React.useMemo(
        () => checked.ok && !computationOnly ? IUI_AST.deriveState(checked.derivePlan, state) : { state, errors: 0 },
        [checked, computationOnly, state],
      )
      const parserDiagnostics = Array.isArray(degraded) ? degraded : []
      if (!checked.ok) return renderIuiFallback({ ...checked, format, degraded: parserDiagnostics, streaming, source })
      if (computationOnly) return renderIuiFallback({
        fallback: streaming ? '' : checked.ast.fallback,
        format, errors: ['片段只有派生状态，未提供可呈现内容'], degraded: parserDiagnostics, streaming, source,
      })
      const degradation = [...parserDiagnostics, ...checked.diagnostics]
      const degradedCount = parserDiagnostics.length + checked.degraded
      const ast = checked.ast
      const deriveErrors = derived.errors
      const { node, visible, textOf } = createNodeRenderer({
        scopedState: derived.state, state, setState, ast, sampleKey, activePlayback, streaming, enter,
        density, adaptive, openDetails, setOpenDetails,
      })
      const frame = DENSITY_STYLE[adaptive ? 'inline' : density]
      const hasOutput = (item) => {
        if (!visible(item)) return false
        if (item.degraded === true) return textOf(item.props.text).trim() !== ''
        if (item.type === 'derive' || DENSITY_CONTROLS.has(item.type) || (item.type === 'button' && item.props.action !== 'copy')) return false
        if (['column', 'row', 'grid', 'card', 'paragraph', 'views', 'view'].includes(item.type)) return item.children.some(hasOutput)
        return true
      }
      if ((degradedCount > 0 || deriveErrors > 0) && !hasOutput(ast.root)) {
        return renderIuiFallback({ fallback: ast.fallback, format, errors: degradation, degraded: deriveErrors > 0 ? [String(deriveErrors) + ' derive errors'] : [], streaming, source })
      }
      return h(
        'div',
        // 流式分片期间不挂入场动画：逐分片重挂载会让淡入闪成频闪
        {
          className: enter ? 'miopiik-enter' : undefined,
          'data-iui-output': 'ok',
          'data-iui-format': format ?? 'json',
          'data-iui-degraded': String(degradedCount),
          'data-iui-diagnostics': degradation.length > 0 ? diagnosticText(degradation) : undefined,
          'data-iui-streaming': streaming === true ? '1' : undefined,
          'data-iui-live-origin': mountedWhileStreaming.current ? '1' : undefined,
          'data-iui-density': density,
          'data-iui-surface': adaptive || density === 'inline' ? 'flow' : 'frame',
          'data-iui-derive-errors': String(deriveErrors),
          style: { display: 'flex', flexDirection: 'column', minWidth: 0, overflowWrap: 'anywhere', ...frame, gap: DENSITY_STYLE[density].gap },
        },
        // inline 密度嵌在正文里：标题用小号弱化样式，避免抢正文层级
        ast.title ? h('div', { style: density === 'inline' ? { fontSize: 11, fontWeight: 600, color: C.muted, lineHeight: '16px' } : { fontSize: 13, fontWeight: 600 } }, ast.title) : null,
        node(ast.root, 'root'),
        streaming !== true && (degradedCount > 0 || deriveErrors > 0) ? renderIuiNotice('部分内容暂不可用。', { 'data-iui-partial': '1', style: { color: C.muted, fontSize: '0.875em' } }) : null,
      )
    }

    /** Both the legacy sheet and HTML component slots paint the same validated nodes. */
    function createNodeRenderer({
      scopedState, state, setState, ast, sampleKey, activePlayback, streaming, enter,
      density, adaptive, openDetails, setOpenDetails, artwork,
    }) {
      const scope = { state: scopedState, data: {} }
      const resolve = (value) => IUI_AST.resolveValue(value, scope)
      const visible = (item) => isItemVisible(item, resolve, scope)
      const expressionResults = new Map()
      const evaluateInSheet = (expression) => {
        if (expressionResults.has(expression.source)) return expressionResults.get(expression.source)
        const result = IUI_EXPR.evaluateExpr(expression, scope)
        const value = result.ok ? result.value : undefined
        expressionResults.set(expression.source, value)
        return value
      }
      const resolveDataset = (item, value) => item.datasetExpression === undefined
        ? resolve(value) : evaluateInSheet(item.datasetExpression)
      const isTextScalar = (value) => typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)
      const textOf = (value) => isTextScalar(value) ? String(value) : ''
      const resolveText = (value) => {
        // A whole-property reference is data; references quoted in prose remain authored text.
        const binding = IUI_AST.readBinding(value)
        if (binding.scope === undefined && typeof value === 'string' && /^\$(?:state|data)\.[A-Za-z0-9_.]+$/u.test(value)) return undefined
        const resolved = resolve(value)
        return isTextScalar(resolved) ? resolved : undefined
      }
      const resolveReadout = (item, field) => {
        const expression = item.readoutExpressions?.[field]
        if (expression === undefined) return resolveText(item.props[field])
        const value = evaluateInSheet(expression)
        return isTextScalar(value) ? value : undefined
      }
      const fallbackNode = (text, key, tag) => typeof text === 'string' && text.trim() !== ''
        ? h(tag, { key, 'data-iui-node-fallback': '1', style: { overflowWrap: 'anywhere' } }, text)
        : null
      const updateState = (path, value) => setState((prev) => writeStatePath(prev, path, value))
      const toggleDetails = (detailsId) => {
        setOpenDetails((prev) => {
          const next = new Map(prev)
          next.set(detailsId, !(next.get(detailsId) === true))
          return next
        })
      }
      // 当前栅格容器的声明列数：跨列卡片据此收敛，折叠后不得产生隐式列。
      let gridColumnCount = null
      // 语义权重在 node() 出口统一落属性/视觉，分支内部不重复处理。
      const node = (item, key) => (item === null || item === undefined ? null : applyWeight(nodeRaw(item, key), weightOf(item.props)))
      const nodeRaw = (item, key) => {
        const props = item.props ?? {}
        // when/is：本地显隐（可选 is 做等值切换）。只读 $state，不执行任何表达式。
        if (!visible(item)) return null
        if (item.degraded === true) return fallbackNode(item.props.text, key, 'div')
        if (item.type === 'derive') return null
        if (item.type === 'text') {
          const text = resolveReadout(item, 'text')
          return text === undefined ? renderIuiNotice(item.fallback, { key, 'data-iui-binding-unavailable': '1' })
            : h('div', { key, 'data-iui-text': '' }, textOf(text))
        }
        if (item.type === 'divider') {
          const label = resolveText(props.label)
          if (!label) return h('hr', { key, 'data-iui-divider': '1', style: { border: 'none', borderTop: `1px solid ${C.border}`, width: '100%' } })
          return h(
            'div',
            { key, 'data-iui-divider': '1', style: { display: 'flex', alignItems: 'center', gap: 8, width: '100%' } },
            h('span', { style: { fontSize: 11, color: C.muted, whiteSpace: 'nowrap' } }, textOf(label)),
            h('span', { style: { flex: '1 1 auto', borderTop: `1px solid ${C.border}` } }),
          )
        }
        if (item.type === 'metric') {
          const tone = TONE_COLORS[props.tone] ?? [null, C.muted]
          const label = resolveText(props.label)
          const value = resolveReadout(item, 'value')
          const unit = resolveText(props.unit)
          const unavailable = value === undefined || value === null
          if (unavailable && item.fallback) return renderIuiNotice(item.fallback, { key, 'data-iui-binding-unavailable': '1' })
          const grouped = Number.isSafeInteger(value) && Math.abs(value) >= 1000
          const displayedValue = grouped ? chartNumber.format(value) : String(value)
          const displayedUnit = textOf(unit)
          const narrative = adaptive && typeof value === 'string' && !/^[+-]?\d[\d,.]*(?::\d\d?){0,2}%?$/u.test(value.trim())
          const delta = resolveReadout(item, 'delta')
          const deltaTone = props.tone === undefined || props.tone === 'neutral' ? 'neutral' : props.tone
          const deltaColor = deltaTone === 'neutral' ? C.muted : TONE_COLORS[deltaTone][1]
          const described = resolveText(props.caption ?? props.note)
          return h(
            'div',
            { key, 'data-iui-metric': textOf(label), 'data-iui-metric-narrative': narrative ? '1' : undefined, style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, gridColumn: narrative ? '1 / -1' : undefined } },
            h('div', { className: 'miopiik-control-label' }, textOf(label)),
            h('div', { className: 'miopiik-metric-value', 'data-iui-binding-unavailable': unavailable ? '1' : undefined, 'aria-label': unavailable ? '结果暂不可用' : undefined, style: { fontSize: narrative ? 14 : METRIC_FONT_SIZE[props.weight] ?? 20, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: props.tone ? tone[1] : C.text } },
              unavailable ? '—' : displayedValue,
              unavailable || displayedUnit === '' ? null : h('span', { className: 'miopiik-metric-unit' }, displayedUnit),
            ),
            delta !== undefined && delta !== null && String(delta) !== ''
              ? h('div', { 'data-iui-delta-tone': deltaTone, style: { fontSize: 11 } },
                h('span', { 'data-iui-delta': String(delta), style: { color: deltaColor } }, String(delta)),
                // 颜色不是唯一通道：读屏顺序里紧跟一句语义，颜色只强化它。
                h('span', { className: 'miopiik-sr', 'data-iui-delta-semantic': deltaTone }, `（${DELTA_TONE_TEXT[deltaTone]}）`),
              )
              : null,
            textOf(described) === '' ? null : h('div', { style: { fontSize: 10, color: C.muted } }, textOf(described)),
          )
        }
        if (item.type === 'segmented') {
          const label = resolveText(props.label)
          const binding = IUI_AST.readBinding(props.bind)
          const current = binding.scope === 'state' ? readStatePath(scopedState, binding.key) : undefined
          const options = Array.isArray(props.options) ? props.options : []
          const selectedIndex = options.findIndex((option) => sameValue(option?.value, current))
          return h(
            'div',
            { key, className: 'miopiik-choices miopiik-labeled-control', role: 'group', 'aria-label': label ? textOf(label) : undefined },
            label ? h('span', { className: 'miopiik-control-label' }, textOf(label)) : null,
            h(IuiNativeSegmented, {
              options,
              selectedIndex,
              label: label ? textOf(label) : '选项',
              onSelect: (index) => {
                if (binding.scope !== 'state') return
                const option = options[index]
                if (option === undefined) return
                setState((prev) => writeStatePath(prev, binding.key, option.value))
              },
            }),
          )
        }
        if (item.type === 'toggle') {
          const label = resolveText(props.label)
          const binding = IUI_AST.readBinding(props.bind)
          const current = binding.scope === 'state' ? readStatePath(scopedState, binding.key) : undefined
          const on = current === true || current === 'true'
          const ariaLabel = label ? textOf(label) : '开关'
          return h(
            'label',
            { key, className: 'miopiik-labeled-control miopiik-switch-label', 'data-iui-toggle': on ? 'on' : 'off' },
            label ? h('span', { className: 'miopiik-control-label' }, textOf(label)) : null,
            h(IuiNativeSwitch, {
              key: `${key}-ctl`,
              checked: on,
              label: ariaLabel,
              onChange: (next) => {
                if (binding.scope !== 'state') return
                setState((prev) => writeStatePath(prev, binding.key, next))
              },
            }),
          )
        }
        if (item.type === 'slider') {
          const label = resolveText(props.label)
          const unit = resolveText(props.unit)
          const binding = IUI_AST.readBinding(props.bind)
          const min = typeof props.min === 'number' && Number.isFinite(props.min) ? props.min : 0
          const max = typeof props.max === 'number' && Number.isFinite(props.max) && props.max > min ? props.max : Math.max(100, min + 1)
          const stepSize = typeof props.step === 'number' && Number.isFinite(props.step) && props.step > 0 ? props.step : 1
          const current = binding.scope === 'state' ? readStatePath(scopedState, binding.key) : undefined
          const raw = Number(current)
          const value = Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : min
          return h(IuiSlider, {
            key, min, max, step: stepSize, value, label: textOf(label), unit: textOf(unit),
            play: props.play, streaming, activePlayback, sampleKey, statePath: binding.key,
            apply: (next) => {
              if (binding.scope === 'state') setState((prev) => writeStatePath(prev, binding.key, next))
            },
          })
        }
        if (item.type === 'input') {
          const label = resolveText(props.label)
          const binding = IUI_AST.readBinding(props.bind)
          const current = binding.scope === 'state' ? readStatePath(scopedState, binding.key) : undefined
          const ariaLabel = label ? textOf(label) : '文本输入'
          return h(
            'label',
            { key, className: 'miopiik-labeled-control', 'data-iui-input': '1' },
            label ? h('span', { className: 'miopiik-control-label' }, textOf(label)) : null,
            h('input', {
              key: `${key}-ctl`,
              type: 'text',
              value: current === undefined || current === null ? '' : String(current),
              maxLength: IUI_AST.LIMITS.text,
              placeholder: textOf(resolveText(props.placeholder)),
              'aria-label': ariaLabel,
              onChange: (event) => {
                if (binding.scope !== 'state') return
                setState((prev) => writeStatePath(prev, binding.key, event.target.value))
              },
            }),
          )
        }
        if (item.type === 'steps') {
          return h(
            'div',
            { key, className: 'miopiik-enter', 'data-iui-steps': String(item.children.length), style: { display: 'flex', flexDirection: 'column', minWidth: 0 } },
            ...item.children.map((child, index) => {
              if (child.degraded === true) return fallbackNode(child.props.text, `${key}-${index}`, 'div')
              const cp = child.props ?? {}
              const title = resolveText(cp.title)
              const note = resolveText(cp.note)
              const toneColor = (TONE_COLORS[cp.tone] ?? [null, C.text])[1]
              const glyph = { success: '✓', warning: '!', danger: '✕' }[cp.tone] ?? String(index + 1)
              const dotState = cp.tone === 'success' ? 'done' : cp.tone === 'warning' ? 'warning' : cp.tone === 'danger' ? 'error' : 'idle'
              const Dot = IUI_UI?.StateDot
              const dot = Dot
                ? h(Dot, { state: dotState, appearance: 'step', size: 18 })
                : h('span', { key: 'dot', style: { boxSizing: 'border-box', width: 18, height: 18, borderRadius: 999, border: `1px solid ${cp.tone ? toneColor : C.border}`, color: cp.tone ? toneColor : C.muted, fontSize: 10, lineHeight: '16px', textAlign: 'center', flex: 'none' } }, glyph)
              const last = index === item.children.length - 1
              return h(
                'div',
                { key: `${key}-${index}`, style: { display: 'flex', gap: 10 } },
                h(
                  'div',
                  { key: 'rail', style: { display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 'none' } },
                  dot,
                  last ? null : h('span', { key: 'line', style: { width: 1, flex: '1 1 auto', minHeight: 8, background: C.border, marginTop: 2 } }),
                ),
                h(
                  'div',
                  { key: 'body', style: { paddingBottom: last ? 0 : 10, minWidth: 0 } },
                  h('div', { key: 'title', style: { fontSize: 12, fontWeight: 600, color: C.text, lineHeight: '18px' } }, textOf(title)),
                  textOf(note) === '' ? null : h('div', { key: 'note', style: { fontSize: 11, color: C.muted, lineHeight: '17px', marginTop: 1 } }, textOf(note)),
                ),
              )
            }),
          )
        }
        if (item.type === 'paragraph') {
          // badge/icon/code 的样式与字形统一来自 shared/inline-tokens.js，避免第二套映射。
          const inline = (child, index) => applyWeight(inlineRaw(child, index), weightOf(child?.props ?? {}))
          const inlineRaw = (child, index) => {
            const key2 = `${key}-${index}`
            if (!visible(child)) return null
            if (child.degraded === true) return fallbackNode(child.props.text, key2, 'span')
            if (child.type === 'text') {
              const text = resolveReadout(child, 'text')
              return h('span', { key: key2, 'data-iui-binding-unavailable': text === undefined ? '1' : undefined }, text === undefined ? (child.fallback || '—') : textOf(text))
            }
            if (child.type === 'badge') {
              const text = resolveText(child.props.text)
              if (text === undefined) return fallbackNode(child.fallback, key2, 'span')
              return h(IuiNativeBadge, { key: key2, tone: child.props.tone, text: String(text), style: { margin: '0 2px' } })
            }
            if (child.type === 'emphasis') return h(child.props.strong === false ? 'em' : 'strong', { key: key2 }, textOf(resolveText(child.props.text)))
            if (child.type === 'code') {
              const spec = INLINE_TOKENS.describeInlineNode({ type: 'code', props: { text: resolve(child.props.text) } })
              return h('code', { key: key2, style: spec.style }, spec.text)
            }
            // href 不参与绑定解析：链接目标保持静态白名单，避免状态数据变成任意跳转目标。
            if (child.type === 'link') return h('a', { key: key2, href: String(child.props.href ?? ''), target: '_blank', rel: 'noreferrer noopener', style: { color: C.brand, textDecoration: 'underline' } }, textOf(resolveText(child.props.text)))
            if (child.type === 'icon') {
              const label = resolveText(child.props.label ?? child.props.name)
              const spec = INLINE_TOKENS.describeInlineNode({ type: 'icon', props: { ...child.props, label: label ?? child.props.label ?? child.props.name } })
              return h('span', { key: key2, ...spec.attrs, style: spec.style }, spec.text)
            }
            return h('span', { key: key2 }, '')
          }
          return h(
            'div',
            { key, 'data-iui-inline': String(item.children.length), style: { display: 'block', overflowWrap: 'break-word' } },
            ...item.children.map(inline),
          )
        }
        if (item.type === 'badge') {
          const text = resolveText(props.text)
          if (text === undefined) return renderIuiNotice(item.fallback, { key, 'data-iui-binding-unavailable': '1' })
          return h(IuiNativeBadge, { key, tone: props.tone, text: textOf(text) })
        }
        if (item.type === 'diagram') return h(IuiDiagram, { key, item, resolve, resolveText, visible, artwork })
        if (item.type === 'drawing') return h(IuiDrawing, { key, item, resolve, resolveDataset, scope, visible, updateState, streaming, adaptive })
        if (item.type === 'views') return h(IuiViews, {
          key, item, resolve, visible, updateState, streaming,
          render: (child, index) => node(child, `${key}-${index}`),
        })
        if (item.type === 'callout') {
          const tone = String(props.tone ?? 'neutral')
          const color = (TONE_COLORS[tone] ?? TONE_COLORS.neutral)[1]
          const title = resolveText(props.title)
          const text = resolveText(props.text)
          const kids = item.children.map((child, index) => node(child, `${key}-${index}`)).filter(Boolean)
          if (!title && !text && kids.length === 0) return renderIuiNotice(item.fallback, { key, 'data-iui-binding-unavailable': '1' })
          return h(
            'div',
            { key, 'data-iui-callout': tone, style: { display: 'flex', flexDirection: 'column', gap: 6, borderLeft: `3px solid ${color}`, background: 'rgba(127,127,127,0.07)', borderRadius: 6, padding: '8px 10px' } },
            title ? h('div', { style: { fontSize: 12, fontWeight: 600, color } }, textOf(title)) : null,
            textOf(text) === '' ? null : h('div', { style: { fontSize: 12, lineHeight: '18px', color: C.text } }, textOf(text)),
            ...kids,
          )
        }
        if (item.type === 'progress') {
          const label = resolveText(props.label)
          const shown = resolveReadout(item, 'value')
          const numeric = Number(shown)
          const max = props.max === undefined ? 1 : Number(resolveReadout(item, 'max'))
          if (shown === '' || !Number.isFinite(numeric) || numeric < 0 || !Number.isFinite(max) || max <= 0) {
            return renderIuiNotice(item.fallback, { key, 'data-iui-progress-unavailable': '1' })
          }
          const ratio = Math.min(1, numeric / max)
          return h(
            'div',
            { key, className: 'miopiik-progress' },
            label ? h('div', { className: 'miopiik-control-label' }, textOf(label)) : null,
            h('div', {
              className: 'miopiik-progress-track', role: 'progressbar', 'aria-label': textOf(label) || '进度',
              'aria-valuenow': String(Math.round(ratio * 100)), 'aria-valuemin': '0', 'aria-valuemax': '100',
              style: { '--iui-progress-tone': (TONE_COLORS[props.tone] ?? [null, C.brand])[1] },
            }, h('div', { className: 'miopiik-progress-fill', style: { width: `${ratio * 100}%` } })),
          )
        }
        if (item.type === 'empty') {
          const glyph = { check: '✓', alert: '!', dot: '•', 'arrow-right': '→', spark: '✳', chart: '▤', layers: '▦', shield: '⛨', clock: '◷', inbox: '▣', info: 'ℹ' }
          const title = resolveText(props.title)
          const description = resolveText(props.description ?? props.text)
          return h(
            'div',
            { key, 'data-iui-empty': '1', style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, textAlign: 'center', padding: '14px 0', color: C.muted } },
            props.icon ? h('div', { style: { fontSize: 18, lineHeight: '22px' } }, glyph[props.icon] ?? '•') : null,
            title ? h('div', { style: { fontSize: 12, fontWeight: 600, color: C.text } }, textOf(title)) : null,
            textOf(description) === '' ? null : h('div', { style: { fontSize: 11, lineHeight: '17px', maxWidth: 320 } }, textOf(description)),
          )
        }
        if (item.type === 'card') {
          const title = resolveText(props.title)
          const subtitle = resolveText(props.subtitle)
          const span = Number(props.span ?? 1)
          // 跨列数不写内联 grid-column（会压过容器查询），改为 data 属性 + CSS：
          // 宽屏按声明跨列，窄容器下由 @container 统一铺满整行，绝不产生隐式列。
          const declaredSpan = Number.isFinite(span) && span > 1
            ? Math.max(2, Math.min(3, Math.round(span), gridColumnCount ?? 3))
            : 1
          const kids = item.children.map((child, index) => node(child, `${key}-${index}`))
          return h(
            'div',
            {
              key,
              'data-iui-container': 'card',
              'data-iui-card-span': declaredSpan > 1 ? String(declaredSpan) : undefined,
              style: {
                display: 'flex',
                flexDirection: 'column',
                gap: Number(props.gap ?? 8),
                border: `1px solid ${C.border}`,
                borderRadius: 10,
                padding: 12,
                minWidth: 0,
              },
            },
            title ? h('div', { style: { fontSize: 12, fontWeight: 600, color: C.text } }, textOf(title)) : null,
            subtitle ? h('div', { style: { fontSize: 10, color: C.muted } }, textOf(subtitle)) : null,
            ...kids,
          )
        }
        if (item.type === 'grid') {
          const declared = Number(props.columns)
          const declaredColumns = Number.isFinite(declared) && declared > 1 ? Math.max(1, Math.min(6, Math.round(declared))) : 0
          const rawGap = Number(props.gap ?? 10)
          const gridGap = Number.isFinite(rawGap) ? rawGap : 10
          // 列模板只由样式表决定：内联 gridTemplateColumns 会压过 CSS 折叠规则。
          // 声明列数与间隙落到 CSS 变量（生产 React 走 setProperty；样式表另用 data 属性兜底）。
          const previousColumns = gridColumnCount
          gridColumnCount = declaredColumns > 0 ? declaredColumns : null
          const kids = item.children.map((child, index) => node(child, `${key}-${index}`))
          gridColumnCount = previousColumns
          return h(
            'div',
            {
              key,
              'data-iui-container': 'grid',
              className: declaredColumns > 0 ? 'miopiik-grid' : 'miopiik-grid miopiik-grid-flow',
              'data-iui-grid-cols': declaredColumns > 0 ? String(declaredColumns) : undefined,
              'data-iui-grid-gap': declaredColumns > 0 ? `${gridGap}px` : undefined,
              style: {
                ...(declaredColumns > 0
                  ? { '--iui-grid-cols': String(declaredColumns), '--iui-grid-gap': `${gridGap}px` }
                  : {}),
                alignItems: props.align === 'stretch' ? 'stretch' : undefined,
                gap: gridGap,
              },
            },
            ...kids,
          )
        }
        if (item.type === 'table') {
          // columns/rows/caption 都允许绑定：先 resolve，再**重新执行**静态校验器同款预算。
          // 绑定值来自派生状态，不能因为绕过 validateAst 的静态检查就放宽 12 列 / 200 行 / 体积预算。
          const resolvedRows = resolveDataset(item, props.rows)
          const positional = props.columns === undefined
          const resolvedColumns = positional ? IUI_AST.positionalTableColumns(resolvedRows) : resolve(props.columns)
          const columnsValid = Array.isArray(resolvedColumns)
            && (positional || resolvedColumns.length >= 1)
            && resolvedColumns.length <= 12
            && resolvedColumns.every((column) => typeof column === 'string'
              || (isRecordValue(column) && typeof column.label === 'string' && (column.key === undefined
                || (typeof column.key === 'string' && !RESERVED_STATE_KEYS.has(column.key) && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/u.test(column.key)))))
          const rowsValid = Array.isArray(resolvedRows)
            && resolvedRows.length <= 200
            && resolvedRows.every((row) => Array.isArray(row) || isRecordValue(row))
          let withinBudget = false
          if (columnsValid && rowsValid) {
            try {
              withinBudget = JSON.stringify({ columns: resolvedColumns, rows: resolvedRows }).length <= IUI_AST.LIMITS.stateBytes
            } catch {
              withinBudget = false
            }
          }
          if (!columnsValid || !rowsValid || !withinBudget) {
            return renderIuiNotice(item.fallback, { key, 'data-iui-table-invalid': '1' })
          }
          const normalized = IUI_AST.tableMatrix({ columns: resolvedColumns, rows: resolvedRows })
          const columns = normalized.columns
          // 单元格若被绑定成对象/数组，String() 会渲染成 [object Object]：降级为 '—'（不猜测结构）
          const cellText = (cell) => (cell === null || cell === undefined ? '' : typeof cell === 'object' ? '—' : String(cell))
          if (columns.length === 0) {
            return h('div', { key, 'data-iui-table-empty': '1', role: 'status', style: { fontSize: 12, color: C.muted, padding: '10px 0' } }, '暂无有效表格数据')
          }
          // filter：本地文本过滤（大小写不敏感、全字段匹配）。只读绑定值，不过滤即全量。
          const filterValue = resolve(props.filter)
          const query = filterValue === undefined || filterValue === null ? '' : String(filterValue).trim().toLowerCase()
          const allRows = normalized.rows
          const filtered = query === '' ? allRows : allRows.filter((row) => row.some((cell) => String(cell ?? '').toLowerCase().includes(query)))
          const rows = filtered.length === 0 && query !== '' ? [columns.map((_, cellIndex) => (cellIndex === 0 ? '无匹配项' : ''))] : filtered
          const captionValue = resolveText(props.caption)
          const captionText = [
            captionValue ? String(captionValue) : '',
            query !== '' ? `已过滤 ${filtered.length}/${allRows.length} 行` : '',
          ].filter((part) => part !== '').join(' · ')
          const tableNode = h(
            'table',
            { 'aria-label': captionText === '' ? `数据表，${rows.length} 行 ${columns.length} 列` : captionText, style: { width: columns.length < 4 ? '100%' : 'auto', borderCollapse: 'collapse', color: C.text } },
            positional ? null : h(
              'thead',
              null,
              h(
                'tr',
                null,
                ...columns.map((column, index) =>
                  h('th', { key: `h${index}`, scope: 'col' }, String(column)),
                ),
              ),
            ),
            h(
              'tbody',
              null,
              ...rows.map((row, rowIndex) =>
                h(
                  'tr',
                  { key: `r${rowIndex}` },
                  ...columns.map((_, cellIndex) => {
                    const rowLabel = positional && cellIndex === 0
                    return h(rowLabel ? 'th' : 'td', { key: `c${cellIndex}`, scope: rowLabel ? 'row' : undefined }, cellText(Array.isArray(row) ? row[cellIndex] : ''))
                  }),
                ),
              ),
            ),
          )
          // 过滤结果用 live region 播报，读屏用户能听到行数变化
          const tableFooter = query === ''
            ? (captionText !== '' ? h('div', { style: { fontSize: 10, color: C.muted, paddingTop: 4 } }, captionText) : null)
            : h('div', { role: 'status', 'aria-live': 'polite', style: { fontSize: 10, color: C.muted, paddingTop: 4 } }, captionText)
          return h(
            IuiTableScroll,
            {
              key,
              label: '数据表',
              wrapper: {
                className: 'miopiik-enter',
                'data-iui-table': String(filtered.length),
                'data-iui-table-filtered': query === '' ? undefined : '1',
                'data-iui-table-cols': String(columns.length),
              },
            },
            tableNode,
            tableFooter,
          )
        }
        if (item.type === 'row' || item.type === 'column') {
          const isRow = item.type === 'row'
          const isFlowRow = isRow && adaptive
          const isMetricColumn = !isRow && adaptive && item.children.length > 1 && item.children.every((child) => child.type === 'metric')
          const rawGap = Number(props.gap ?? DENSITY_STYLE[density].gap)
          const rowGap = Number.isFinite(rawGap) ? rawGap : DENSITY_STYLE[density].gap
          const isGridRow = isRow && !isFlowRow
          const declaredRowColumns = isGridRow ? Math.max(1, item.children.length) : 0
          const style = { gap: rowGap }
          if (isFlowRow) Object.assign(style, { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', minWidth: 0 })
          else if (isGridRow) Object.assign(style, {
            display: 'grid',
            ...(declaredRowColumns > 1
              ? { '--iui-grid-cols': String(declaredRowColumns), '--iui-grid-gap': `${rowGap}px` }
              : {}),
          })
          else if (isMetricColumn) Object.assign(style, { display: 'flex', flexWrap: 'wrap', minWidth: 0 })
          else Object.assign(style, { display: 'flex', flexDirection: 'column' })
          // 行子项同样计入当前栅格列数：行内跨列卡片折叠时不产生隐式列。
          const previousColumns = gridColumnCount
          gridColumnCount = declaredRowColumns > 1 ? declaredRowColumns : null
          let contents = item.children.map((child, index) => {
            const childKey = `${key}-${index}`
            const content = node(child, childKey)
            return isFlowRow && content !== null ? h('div', { key: childKey, style: flowItemStyle(child) }, content) : content
          })
          gridColumnCount = previousColumns
          if (!isRow && adaptive && !isMetricColumn) {
            const groups = []
            for (let index = 0; index < item.children.length;) {
              if (item.children[index].type !== 'metric') {
                groups.push(contents[index])
                index += 1
                continue
              }
              const start = index
              while (item.children[index]?.type === 'metric') index += 1
              const metrics = contents.slice(start, index).filter((content) => content !== null)
              if (metrics.length < 2) {
                groups.push(...metrics)
                continue
              }
              const followsDrawing = item.children[start - 1]?.type === 'drawing' && contents[start - 1] !== null
              groups.push(h('div', {
                key: `${key}-metric-run-${start}`,
                className: followsDrawing ? 'miopiik-metric-row miopiik-metric-strip' : 'miopiik-metric-row',
                style: { display: 'flex', flexWrap: 'wrap', minWidth: 0, gap: style.gap },
              }, ...metrics))
            }
            contents = groups
          }
          const containerProps = { key, 'data-iui-container': item.type, style }
          if (isGridRow) {
            containerProps.className = 'miopiik-grid miopiik-row-grid'
            containerProps['data-iui-grid-cols'] = String(declaredRowColumns)
            containerProps['data-iui-grid-gap'] = `${rowGap}px`
          } else if (isMetricColumn) {
            containerProps.className = 'miopiik-metric-row'
          }
          return h('div', containerProps, ...contents)
        }
        if (item.type === 'chart') {
          const series = resolveDataset(item, props.series)
          const kind = String(props.kind ?? 'bar')
          const binding = IUI_AST.readBinding(props.bind)
          const linked = binding.scope === 'state'
          const timeOptions = {
            cursor: resolve(linked ? props.bind : props.cursor), scrub: props.scrub, marks: resolve(props.marks),
            play: props.play, streaming, activePlayback, sampleKey, statePath: linked ? binding.key : undefined,
            onScrub: linked ? (value) => setState((prev) => writeStatePath(prev, binding.key, value)) : undefined,
          }
          const xUnit = kind === 'interval' || props.xScale === 'linear' ? textOf(resolveText(props.xUnit)).slice(0, 16) : ''
          if (kind === 'interval') return h(IuiIntervalChart, {
            key, series, domain: props.domain === undefined ? undefined : resolve(props.domain) ?? null,
            label: textOf(resolveText(props.title)), xUnit, source: textOf(resolveText(props.source)),
            fallback: item.fallback, enter, weight: props.weight, ...timeOptions,
          })
          const yUnit = textOf(resolveText(props.yUnit)).slice(0, 16)
          const { rows, traces } = normalizeChart(series, props.xScale, xUnit)
          if (rows === null && traces === null) return renderIuiNotice(item.fallback, { key, 'data-iui-chart-empty': '1' })
          const chartOptions = { xScale: props.xScale, xUnit, yUnit, ...timeOptions }
          const plot = traces === null
            ? renderChart(rows, kind, chartSummary(rows, kind, xUnit, yUnit), chartOptions)
            : h(IuiLineChart, {
              traces, ...chartOptions,
              label: `共享坐标折线图。${traces.map((trace) => `${trace.label}：${trace.rows.slice(0, 3).map(([x, y]) => `${x}${xUnit} ${y}${yUnit}`).join('，')}，共 ${trace.rows.length} 个数据点`).join('。')}`,
            })
          const source = resolveText(props.source)
          return h(
            'div',
            { key, className: enter ? 'miopiik-enter miopiik-chart-frame' : 'miopiik-chart-frame', 'data-iui-chart': kind, 'data-iui-chart-scale': props.xScale },
            plot,
            textOf(source) === '' ? null : h('div', { className: 'miopiik-chart-source' }, `来源：${textOf(source)}`),
          )
        }
        if (item.type === 'details') {
          return h(IuiDetails, {
            key,
            item,
            render: (child, index) => node(child, `${key}-${index}`),
            resolve,
            resolveText,
            open: openDetails.get(key) === true,
            onToggle: () => toggleDetails(key),
          })
        }
        if (item.type === 'button') {
          if (props.action === 'copy') return h(IuiCopyAction, { key, item, resolve, resolveText })
          const binding = IUI_AST.readBinding(props.bind)
          const value = resolve(props.value)
          const disabled = IUI_AST.localActionValue(state, ast.state, props, value) === undefined
          return h(IuiNativeButton, {
            key,
            variant: 'outline',
            size: 'sm',
            'data-iui-action': props.action,
            disabled,
            onClick: () => setState((prev) => {
              const next = IUI_AST.localActionValue(prev, ast.state, props, value)
              return next === undefined ? prev : writeStatePath(prev, binding.key, next)
            }),
            style: { alignSelf: 'start' },
          }, textOf(resolveText(props.label)))
        }
        return null
      }
      return { node, visible, textOf }
    }

    /** A disclosure whose open state belongs to its IUI fragment. */
    function IuiDetails({ item, render, resolve, resolveText, open, onToggle, weight }) {
      const props = item.props ?? {}
      const rawLabel = resolveText === undefined ? (resolve === undefined ? props.label : resolve(props.label)) : resolveText(props.label)
      const label = rawLabel === undefined || rawLabel === null || String(rawLabel) === '' ? '详情' : String(rawLabel)
      const bodyId = React.useId()
      const children = Array.isArray(item.children) ? item.children : []
      const expanded = open === true
      const weightStyle = weight !== undefined ? WEIGHT_STYLE[weight] : undefined
      const body = h('div', { id: bodyId, hidden: !expanded, 'data-iui-details-body': expanded ? '1' : undefined, style: { display: expanded ? 'flex' : 'none', flexDirection: 'column', gap: 8, paddingLeft: 2, minWidth: 0 } },
        ...(expanded ? children.map(render) : []),
      )
      const Row = IUI_UI?.DisclosureRow
      if (Row) {
        return h(
          'div',
          { 'data-iui-details': expanded ? 'open' : 'closed', 'data-iui-weight': weightStyle === undefined ? undefined : weight, style: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, ...(weightStyle ?? {}) } },
          h(Row, {
            icon: h('span', { 'aria-hidden': true }, '▸'),
            title: label,
            open: expanded,
            expandable: true,
            expandOnRowClick: true,
            previewChevron: false,
            onToggle: () => {
              if (typeof onToggle === 'function') onToggle()
            },
          }, body),
        )
      }
      return h(
        'div',
        { 'data-iui-details': expanded ? 'open' : 'closed', 'data-iui-weight': weightStyle === undefined ? undefined : weight, style: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, ...(weightStyle ?? {}) } },
        h('button', {
          type: 'button',
          className: 'miopiik-ctl miopiik-disclosure',
          'aria-expanded': expanded ? 'true' : 'false',
          'aria-controls': bodyId,
          onClick: () => {
            if (typeof onToggle === 'function') onToggle()
          },
        }, h('span', { 'aria-hidden': true }, expanded ? '▾' : '▸'), label),
        body,
      )
    }

    /**
     * 待复制载荷：字符串原样、其余 JSON 序列化。
     * 解析失败 → parsed:false（摘要显示 —）；超过 stateBytes → copyable:false（点击一律 unsupported，不假报成功）。
     */
    function copyPayloadOf(value) {
      let text = null
      try {
        const payload = typeof value === 'string' ? value : JSON.stringify(value)
        if (typeof payload === 'string') text = payload
      } catch {
        text = null
      }
      if (text === null) return { parsed: false, copyable: false, bytes: 0, text: null }
      const bytes = text.length
      return bytes > IUI_AST.LIMITS.stateBytes
        ? { parsed: true, copyable: false, bytes, text: null }
        : { parsed: true, copyable: true, bytes, text }
    }

    /** button：唯一宿主授权动作 copy（仅用户点击后写剪贴板）；状态本地，role=status 播报。 */
    function IuiCopyAction({ item, resolve, resolveText, weight }) {
      const [status, setStatus] = React.useState('idle')
      const props = item.props ?? {}
      const action = props.action
      const read = (value) => (resolveText === undefined ? resolve(value) : resolveText(value))
      const rawLabel = read(props.label)
      const label = rawLabel === undefined || rawLabel === null || String(rawLabel) === '' ? '复制' : String(rawLabel)
      const done = read(props.done)
      const unsupported = read(props.unsupported)
      // 可见摘要必须是「真实待复制内容」的可核对版本，不能拿 label 冒充。
      const value = resolve(props.value)
      const payload = copyPayloadOf(value)
      const kind = typeof value === 'string' ? '文本' : 'JSON'
      const summary = payload.copyable ? `待复制：${kind} · ${payload.bytes} 字符` : '待复制：—'
      const baseDone = done === undefined || done === null || String(done) === '' ? '已复制' : String(done)
      const statusText = status === 'ok'
        ? `${baseDone} · ${payload.bytes} 字符`
        : status === 'unsupported'
          ? (unsupported === undefined || unsupported === null || String(unsupported) === '' ? '当前不支持此动作' : String(unsupported))
          : ''
      const copy = () => {
        // 只实现 copy：任何其他 action 一律按不支持处理（AST 校验器已先拒绝）。
        if (action !== 'copy' || !payload.copyable) {
          setStatus('unsupported')
          return
        }
        // 剪贴板缺失/写入被拒（权限/焦点）→ unsupported；不读剪贴板、无网络、不假报成功。
        copyTextToClipboard(payload.text).then((state) => setStatus(state))
      }
      const marked = status === 'ok' || status === 'unsupported' ? status : undefined
      const weightStyle = weight !== undefined ? WEIGHT_STYLE[weight] : undefined
      return h(
        'div',
        { 'data-iui-action-wrap': '1', 'data-iui-weight': weightStyle === undefined ? undefined : weight, style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0, ...(weightStyle ?? {}) } },
        h(IuiNativeButton, {
          variant: 'outline',
          size: 'sm',
          'data-iui-action': 'copy',
          'data-iui-copy-bytes': payload.parsed ? String(payload.bytes) : undefined,
          onClick: copy,
        }, label),
        h('span', {
          'data-iui-copy-summary': '1',
          style: { fontSize: 10, lineHeight: '16px', color: C.muted },
        }, summary),
        payload.copyable ? h('details', { style: { fontSize: 11, minWidth: 0, maxWidth: '100%' } },
          h('summary', { style: { color: C.text, cursor: 'pointer' } }, '预览复制内容'),
          h('pre', { 'data-iui-copy-preview': '1', style: { margin: '4px 0', padding: 6, maxHeight: 144, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, payload.text),
        ) : null,
        h('span', {
          role: 'status',
          'aria-live': 'polite',
          'data-iui-action-status': marked,
          style: { fontSize: 11, lineHeight: '16px', minHeight: 16, color: status === 'unsupported' ? C.muted : TONE_COLORS.success[1] },
        }, statusText),
      )
    }
    function readStatePath(source, path) {
      let cursor = source
      for (const part of String(path).split('.')) {
        if (cursor === null || typeof cursor !== 'object') return undefined
        cursor = cursor[part]
      }
      return cursor
    }
    const writeStatePath = IUI_AST.writeStatePath
    function sameValue(a, b) {
      if (a === b) return true
      try {
        return JSON.stringify(a) === JSON.stringify(b)
      } catch {
        return false
      }
    }

    const TONE_COLORS = {
      neutral: ['rgba(127,127,127,0.14)', C.text],
      info: ['rgba(65,118,230,0.16)', C.brand],
      accent: ['rgba(65,118,230,0.16)', C.brand],
      success: ['rgba(46,160,67,0.16)', '#2ea043'],
      warning: ['rgba(210,153,34,0.18)', '#b08800'],
      danger: ['rgba(218,54,51,0.16)', '#d1242f'],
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

    // Only the host can mount trusted components. The frame still has no script permission.
    const createPortal = (() => { try { return require('react-dom').createPortal } catch { return undefined } })()

    function HtmlComponents({ data }) {
      const activePlayback = React.useRef(null)
      const { node } = createNodeRenderer({
        scopedState: data.scopedState, setState: data.setState, sampleKey: data.revision, artwork: data.artwork,
        activePlayback, streaming: false, enter: false, density: 'inline', adaptive: true,
      })
      return data.slots.map(({ el, item }, index) => {
        // Reset chart/table UI, but keep original SVGs and focused controls
        // connected while the bindings restore their values.
        const key = item.type === 'diagram' ? String(index) : index + '-' + data.revision
        return createPortal(
          h('div', { 'data-iui-output': 'html', 'data-iui-surface': 'flow' }, node(item, key)), el, key,
        )
      })
    }

    function IuiHtmlFrame(props) {
      const [components, setComponents] = React.useState(null)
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
        let componentStyle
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
          componentStyle?.remove()
          componentStyle = undefined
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
          setComponents(null)
          frame.removeAttribute('data-iui-diagnostics')
          frame.removeAttribute('data-iui-degraded')
          body = inner?.body
          if (!body || inner.readyState === 'loading') { body = undefined; return }
          body.addEventListener('toggle', measure, true)
          if (inner.URL === 'about:srcdoc') INLINE_MARKS.mountFrameMarks(body)
          if (!props.streaming && inner.URL === 'about:srcdoc') {
            const report = errors => {
              frame.setAttribute('data-iui-degraded', String(errors.length))
              if (errors.length) frame.setAttribute('data-iui-diagnostics', diagnosticText(errors))
              else frame.removeAttribute('data-iui-diagnostics')
            }
            const publish = typeof createPortal !== 'function' ? undefined : data => {
              if (!componentStyle) {
                componentStyle = inner.createElement('style')
                componentStyle.textContent = IUI_CHROME
                inner.head.prepend(componentStyle)
              }
              setComponents(data)
            }
            try {
              disposeElements = HTML_ELEMENTS.mountHtmlElements(body, { publish, report })
            } catch {
              report(['无法初始化 HTML 扩展'])
            }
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
        // A new settled document must not bind the previous srcdoc while
        // navigation is pending. Its portal children still belong to React.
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
      if (typeof createPortal !== 'function') return frame
      return h(React.Fragment, null, frame, components && h(HtmlComponents, { data: components }))
    }

    /** ```html 沙箱文档（F-42）：HTML 经 iframe 渲染，扩展只在流式结束后绑定——JS 一行不执行（浏览器引擎级强制），
     *  CSP 限制子资源加载；脚本块双保险剔除；高度自动按内容收紧（<!-- height: 480 --> 仅作首次绘制高度）；
     *  超出 256KB 预算降级为提示文本。
     *  风格统一：渲染时从宿主采样设计令牌，注入 mi-* 预设样式（文档自有 <style> 在后，永远能覆盖预设）。 */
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

    const MemoIuiSheet = typeof React.memo === 'function' ? React.memo(IuiSheet) : IuiSheet

    function renderIuiFence(raw, mode = 'complete') {
      const streaming = mode === 'live'
      let text = ''
      try {
        text = String(raw ?? '').trim()
        const document = IUI_DOCUMENT.readIuiDocument(text, mode)
        return document.ok
          ? h(MemoIuiSheet, { document, streaming })
          : renderIuiFallback({ ...document, streaming })
      } catch {
        // 兜底异常也保留原文披露；text 可能尚未赋值，此时不挂披露节点。
        return renderIuiFallback({ errors: ['IUI parse failed'], streaming, source: text })
      }
    }

    /** Native `conversation.chat.markdown.fence` layer for iui / html fences. */
    function IuiFenceLayer({ lang, code, streaming, children }) {
      try {
        if (!iuiIsEnabled()) return children
        if (lang === 'html') return renderHtmlBlock(code, streaming) ?? children
        return renderIuiFence(code, streaming ? 'live' : 'complete')
      } catch {
        return children
      }
    }
