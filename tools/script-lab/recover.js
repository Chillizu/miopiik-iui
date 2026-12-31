// Parse inertly: comments, escaped examples and JSON data blocks are not programs.
// Routing is not a security boundary. Only the separate, user-started sandbox runs JS.
function needsScriptPanel(raw) {
  if (!validSource(raw) || !/(?:<script\b|\bon[a-z]+\s*=)/iu.test(raw)) return false
  const template = document.createElement('template')
  template.innerHTML = raw
  for (const el of template.content.querySelectorAll('*')) {
    if (el.localName === 'script' && !el.hasAttribute('src') &&
        ['', 'text/javascript', 'application/javascript'].includes((el.getAttribute('type') || '').trim().toLowerCase()) &&
        el.textContent.trim()) return true
    if (el.getAttributeNames().some(name => /^on[a-z]+$/u.test(name) && name in el && el.getAttribute(name).trim())) return true
  }
  return false
}

// An isolated SVG, optionally in one figure/div with a plain caption. Never mount
// assistant markup in the host document, or promote raw prose to a JS panel.
function staticFigure(doc, raw) {
  if (!/^<(?:svg|figure|div)\b/iu.test(raw) || !/<\/svg>/iu.test(raw) || !validSource(raw)) return
  const template = doc.createElement('template')
  template.innerHTML = raw
  const parts = el => [...el.childNodes].filter(n => n.nodeType !== 8 && (n.nodeType !== 3 || n.data.trim()))
  const roots = parts(template.content)
  if (roots.length !== 1) return
  const wrapper = roots[0]
  const wrapped = ['figure','div'].includes(wrapper.localName)
  if (!raw.toLowerCase().endsWith('</' + wrapper.localName + '>')) return
  const [svg, caption, extra] = wrapped ? parts(wrapper) : roots
  if (extra || svg?.localName !== 'svg' || !svg.hasAttribute('viewBox') ||
      (caption && (!['figcaption','p'].includes(caption.localName) || caption.childElementCount))) return
  for (const el of template.content.querySelectorAll('*')) {
    if (el.matches('script,foreignObject,iframe,object,embed,image,a,animate,animateTransform,set') ||
        el.getAttributeNames().some(name => /^on/i.test(name))) return
  }
  const figure = doc.createElement('figure')
  figure.dataset.iuiOutput = 'static-svg'
  figure.style.margin = '12px 0'
  const theme = FRAME_THEME.readHostTheme(doc)
  for (const key of ['text','muted','accent','border','bg']) svg.style.setProperty('--mi-' + key, theme[key])
  svg.style.color = theme.text
  const img = doc.createElement('img')
  img.style.cssText = 'display:block;width:100%;max-height:640px;object-fit:contain'
  img.alt = svg.getAttribute('aria-label') || 'SVG 示意图'
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
  const details = doc.createElement('details')
  const summary = doc.createElement('summary')
  summary.textContent = '查看 SVG 源码'
  const pre = doc.createElement('pre')
  pre.style.cssText = 'max-height:300px;overflow:auto;white-space:pre-wrap'
  pre.textContent = raw
  details.append(summary, pre)
  img.onerror = () => { details.open = true }
  figure.append(img)
  if (caption) {
    const label = doc.createElement('figcaption')
    label.textContent = caption.textContent
    figure.append(label)
  }
  figure.append(details)
  return figure
}

function recoverFigure(source) {
  const undo = []
  for (let node = source.firstChild; node;) {
    if (node.nodeType !== 3) { node = node.nextSibling; continue }
    const nodes = []
    while (node?.nodeType === 3) {
      nodes.push([node, node.data])
      node = node.nextSibling
    }
    const raw = nodes.map(pair => pair[1]).join('').trim()
    const figure = staticFigure(source.ownerDocument, raw)
    if (!figure) continue
    source.insertBefore(figure, nodes[0][0])
    for (const [text] of nodes) text.data = ''
    undo.push(() => {
      figure.remove()
      for (const [text, old] of nodes) if (text.parentNode === source && !text.data) text.data = old
    })
  }
  if (undo.length) return () => undo.forEach(fn => fn())
}
