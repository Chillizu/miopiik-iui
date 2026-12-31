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
