/** Typed DOM inputs for the script-free HTML frame. No generated event handlers. */
const INPUT_TYPES = new Set(['range', 'number', 'checkbox', 'radio', 'text', 'search'])

function optionValue(text) {
  if (text.trim() !== '' && Number.isFinite(Number(text))) return Number(text)
  return text
}

/** Named radio groups own one value. Inputs are local to this document. */
export function htmlControls(body) {
  const groups = new Map()
  for (const el of body.querySelectorAll('input[name],select[name]')) {
    if (el.localName === 'input' ? !INPUT_TYPES.has(el.type) : el.multiple) continue
    const group = groups.get(el.name) ?? []
    group.push(el)
    groups.set(el.name, group)
  }
  return groups
}

export function readControl(group) {
  const el = group[0]
  if (el.type === 'radio') {
    const selected = group.find(input => input.checked)
    return selected ? optionValue(selected.value) : ''
  }
  if (el.type === 'checkbox') return el.checked
  if (el.type === 'range' || el.type === 'number') return el.value === '' ? null : el.valueAsNumber
  return el.localName === 'select' ? optionValue(el.value) : el.value
}

export function expandSlider(slot) {
  const doc = slot.ownerDocument
  const input = doc.createElement('input')
  input.type = 'range'
  for (const key of ['name', 'min', 'max', 'step', 'value']) {
    if (slot.hasAttribute(key)) input.setAttribute(key, slot.getAttribute(key))
  }
  const label = doc.createElement('label')
  label.textContent = slot.getAttribute('label') || input.name
  label.append(input)
  slot.replaceChildren(label)
}

// Keep the browser's actual range input (including its keyboard, touch and
// accessibility behavior). Only the painted progress needs help in WebKit.
export function bindRangePaint(body, listen, limit) {
  const inputs = body.querySelectorAll('input[type=range]:not([list],[orient=vertical])')
  if (!inputs.length || inputs.length > limit) return
  // Read before writing. A vertical, custom-painted or separately tinted
  // slider keeps its own track. Portal controls are mounted later.
  const ranges = new Set(Array.from(inputs).filter(input => {
    if (input.hasAttribute('data-mi-range')) return true // reattach to a settled document
    const style = input.ownerDocument.defaultView.getComputedStyle(input)
    return style.appearance === 'auto' && style.writingMode === 'horizontal-tb'
      && style.accentColor === style.color
  }))
  if (!ranges.size) return
  function bound(text, fallback) {
    const n = Number(text)
    return text.trim() && Number.isFinite(n) ? n : fallback
  }
  function paint(input) {
    const min = bound(input.min, 0)
    const max = bound(input.max, 100)
    const ratio = max > min ? (input.valueAsNumber - min) / (max - min) : 0
    input.style.setProperty('--mi-range-ratio', String(Math.min(1, Math.max(0, ratio))))
  }
  for (const input of ranges) {
    input.setAttribute('data-mi-range', '')
    paint(input)
  }
  const repaint = () => ranges.forEach(paint)
  const update = event => { if (ranges.has(event.target)) paint(event.target) }
  listen(body, 'input', update)
  listen(body, 'change', update)
  // With a real pointer click even the microtask checkpoint can precede
  // the native reset. Wait until the browser has restored the form.
  listen(body, 'reset', () => setTimeout(repaint, 0))
  return repaint
}

/** Use the point's own coordinate system, including transformed ancestor groups. */
export function draggableCircle(el, listen, update) {
  const svg = el.ownerSVGElement
  const box = svg?.viewBox.baseVal
  if (!box || !(box.width > 0 && box.height > 0)) return null
  const start = ['cx', 'cy'].map(attr => Number(el.getAttribute(attr) ?? 0))
  if (!start.every(Number.isFinite)) return null
  let current = start
  let held = null
  const name = el.getAttribute('mi-drag')
  const paint = point => {
    current = point
    el.setAttribute('cx', point[0])
    el.setAttribute('cy', point[1])
  }
  function move(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    // Clamp in root user space, then convert back into the circle's local space.
    const screen = svg.getScreenCTM()
    const local = el.getScreenCTM()
    if (!screen || !local) return
    const matrix = screen.inverse().multiply(local)
    const p = new DOMPoint(x, y).matrixTransform(matrix)
    p.x = Math.max(box.x, Math.min(box.x + box.width, p.x))
    p.y = Math.max(box.y, Math.min(box.y + box.height, p.y))
    const next = p.matrixTransform(matrix.inverse())
    // Suppress floating-point noise from inverting the viewport at the viewBox edge.
    if (Number.isFinite(next.x) && Number.isFinite(next.y)) {
      update(name, [Number(next.x.toFixed(6)), Number(next.y.toFixed(6))])
    }
  }
  function mount() {
    el.setAttribute('tabindex', '0')
    if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', name + '，可用方向键移动')
    listen(el, 'pointerdown', event => {
      if (held !== null || event.button !== 0) return
      event.preventDefault()
      if (!el.isConnected) return
      el.setPointerCapture(event.pointerId)
      held = event.pointerId
    })
    listen(el, 'pointermove', event => {
      if (held !== event.pointerId) return
      event.preventDefault()
      const screen = el.getScreenCTM()
      if (!screen) return
      const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(screen.inverse())
      move(p.x, p.y)
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      listen(el, type, event => { if (held === event.pointerId) held = null })
    }
    listen(el, 'keydown', event => {
      const delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] }[event.key]
      if (!Array.isArray(delta)) return
      event.preventDefault()
      const step = event.shiftKey ? 10 : 1
      move(current[0] + delta[0] * step, current[1] + delta[1] * step)
    })
  }
  return { name, start, paint, mount }
}
