/**
 * HTML is the document. Only typed extensions cross into the trusted renderer.
 * No markup or attributes are copied into the host document.
 */
import { compileExpr, evaluateExpr } from './iui-expr.js'
import { LIMITS, validateAst, writeStatePath, deriveState } from './iui-ast.js'
import { bindRangePaint, draggableCircle, expandSlider, htmlControls, readControl } from './html-controls.js'

const HTML = 'http://www.w3.org/1999/xhtml'
const SVG = 'http://www.w3.org/2000/svg'
const GEOMETRY = {
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'],
  text: ['x', 'y'],
  tspan: ['x', 'y'],
  use: ['x', 'y', 'width', 'height'],
}
const ATTRS = new Set(Object.values(GEOMETRY).flat())
const TRANSFORMS = [['translate', [2]], ['rotate', [1, 3]], ['scale', [1, 2]]]
const COMPONENTS = 'mi-chart,mi-table,mi-diagram'
const EXTENSIONS = ['mi-calc', 'mi-slider', 'mi-value', 'mi-if', COMPONENTS, 'mi-lane', 'mi-node', 'mi-edge',
  '[mi-if]', '[mi-drag]', '[mi-opacity]', '[mi-draw]',
  ...[...ATTRS, ...TRANSFORMS.map(([key]) => key)].map(key => '[mi-' + key + ']')].join(',')
const VALID_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/u
const isName = s => typeof s === 'string' && VALID_NAME.test(s) && !(s in Object.prototype)
const scalar = value => Number.isFinite(value) || typeof value === 'string' || typeof value === 'boolean'

function attributes(el, keys) {
  const props = {}
  for (const key of keys) {
    const value = el.getAttribute(key.replace(/[A-Z]/gu, c => '-' + c.toLowerCase()))
    if (value !== null) props[key] = value
  }
  return props
}

function diagramChild(el, artwork, lane = false) {
  if (el.namespaceURI !== HTML) return null
  if (el.localName === 'mi-node') {
    const props = attributes(el, ['id', 'label', 'note', 'tone'])
    if (!el.children.length && !el.textContent.trim()) return { type: 'node', props }
    // The validator keeps the internal id only on surviving nodes. Author ids
    // can repeat across diagrams or be rejected within a diagram.
    const id = 'html-node-' + artwork.size
    artwork.set(id, el)
    props.label ??= el.querySelector('strong')?.textContent.trim() || el.textContent.trim().slice(0, LIMITS.text)
    return { id, type: 'node', props }
  }
  if (!lane && el.localName === 'mi-edge') return { type: 'edge', props: attributes(el, ['from', 'to', 'label', 'kind']) }
  if (!lane && el.localName === 'mi-lane') return {
    type: 'lane', props: attributes(el, ['label']), children: Array.from(el.children, child => diagramChild(child, artwork, true)),
  }
  return null // the AST validator localizes invalid diagram structure
}

function component(el, declare, artwork) {
  const type = el.localName.slice(3)
  const fallback = el.getAttribute('fallback') || (type === 'diagram' ? '' : el.textContent.trim().slice(0, LIMITS.text))
  if (type === 'diagram') {
    return { type, fallback, props: attributes(el, ['title', 'source']), children: Array.from(el.children, child => diagramChild(child, artwork)) }
  }
  const props = attributes(el, type === 'table'
    ? ['columns', 'rows', 'caption', 'filter']
    : ['kind', 'series', 'source', 'title', 'domain', 'xScale', 'xUnit', 'yUnit', 'cursor', 'scrub', 'marks', 'play'])
  for (const key of ['series', 'domain', 'marks', 'columns', 'rows']) {
    if (props[key] === undefined) continue
    try { props[key] = JSON.parse(props[key]) } catch { /* state reference or bounded array expression, validated below */ }
  }
  if (type === 'chart') {
    props.kind ??= 'bar'
    if (props.play !== undefined) props.play = Number(props.play)
    if (props.cursor !== undefined && Number.isFinite(Number(props.cursor))) props.cursor = Number(props.cursor)
    if (props.scrub && el.hasAttribute('name')) {
      const name = el.getAttribute('name')
      if (declare(name, Number(el.getAttribute('value') ?? 0))) props.bind = '$state.' + name
    }
  }
  return { type, fallback, props }
}

/** Bind only numeric attributes. Restore the authored drawing on invalid input. */
function fractionEffect(el, names, values) {
  const originals = names.map(name => el.getAttribute(name))
  return value => {
    const valid = Number.isFinite(value) && value >= 0 && value <= 1
    const next = valid ? values(value) : originals
    names.forEach((name, i) => {
      if (next[i] === null) el.removeAttribute(name)
      else if (String(next[i]) !== el.getAttribute(name)) el.setAttribute(name, next[i])
    })
    return valid
  }
}

const bounded = value => Number.isFinite(value) && Math.abs(value) <= 1e6

// Never evaluate a transform string. Compose only the supported functions
// with checked numeric arguments, in SVG attribute order, once per paint.
function bindTransforms(el, attach) {
  const original = el.getAttribute('transform')
  const parts = []
  for (const [name, sizes] of TRANSFORMS) {
    const attr = 'mi-' + name
    if (!el.hasAttribute(attr)) continue
    const index = parts.length
    parts.push('')
    attach(el, attr, value => {
      const args = Array.isArray(value) ? value : [value]
      const valid = sizes.includes(args.length) && args.every(bounded)
      parts[index] = valid ? name + '(' + args.join(' ') + ')' : ''
      return valid
    })
  }
  return () => {
    const suffix = parts.filter(Boolean).join(' ')
    const next = suffix ? (original ? original + ' ' : '') + suffix : original
    if (el.getAttribute('transform') === next) return
    if (next === null) el.removeAttribute('transform')
    else el.setAttribute('transform', next)
  }
}

/** Expressions can write text, visibility and finite SVG attributes only. */
function compileEffects(elements, warn, pointBySvg) {
  const effects = []
  const transforms = []
  function attach(el, attr, apply, point) {
    const source = el.getAttribute(attr)
    // A standalone coordinate can only refer to the single validated handle
    // in this SVG. Never guess across drawings or rewrite general expressions.
    const axis = point && /^\s*at\(\s*([01])\s*\)\s*$/u.exec(source)
    const compiled = compileExpr(axis ? 'at($state.' + point + ',' + axis[1] + ')' : source)
    const label = el.localName + '.' + attr
    if (!compiled.ok) { warn(label + ' 缺少有效表达式'); apply(undefined); return }
    effects.push({ compiled, apply, label })
  }
  for (const el of elements) {
    // Treat a conditional wrapper like the same attribute on an ordinary element.
    if (el.namespaceURI === HTML && el.localName === 'mi-if' && !el.hasAttribute('mi-if')) {
      el.setAttribute('mi-if', el.getAttribute('expr') ?? '')
    }
    if (el.namespaceURI === HTML && el.localName === 'mi-value') {
      const initial = el.textContent.trim() || '—'
      attach(el, 'expr', value => {
        const valid = scalar(value)
        const text = valid ? String(value) : initial
        if (el.textContent !== text) el.textContent = text
        return valid
      })
    }
    if (el.hasAttribute('mi-if') && (el.namespaceURI === HTML || el.namespaceURI === SVG)) {
      attach(el, 'mi-if', value => {
        el.toggleAttribute('hidden', value !== true)
        return typeof value === 'boolean'
      })
    }
    if (el.namespaceURI !== SVG) continue
    if (TRANSFORMS.some(([name]) => el.hasAttribute('mi-' + name))) {
      if (el.localName === 'g' || el.localName === 'use') transforms.push(bindTransforms(el, attach))
      else warn('动态变换只支持 SVG 的 g 和 use')
    }
    if (el.hasAttribute('mi-opacity')) attach(el, 'mi-opacity', fractionEffect(el, ['opacity'], n => [n]))
    if (el.hasAttribute('mi-draw')) {
      if (['path', 'line', 'polyline', 'polygon', 'circle', 'ellipse', 'rect'].includes(el.localName)) {
        attach(el, 'mi-draw', fractionEffect(el, ['pathLength', 'stroke-dasharray', 'stroke-dashoffset'], n => [1, '1 1', 1 - n]))
      } else warn('mi-draw 需要可描边的 SVG 图形')
    }
    if (!Object.hasOwn(GEOMETRY, el.localName)) continue
    for (const key of GEOMETRY[el.localName]) {
      const attr = 'mi-' + key
      if (!el.hasAttribute(attr)) continue
      if (el.hasAttribute('mi-drag') && (key === 'cx' || key === 'cy')) continue
      const original = el.getAttribute(key)
      attach(el, attr, value => {
        const valid = bounded(value) && (value >= 0 || !/^(?:r|rx|ry|width|height)$/u.test(key))
        const next = valid ? String(value) : original
        if (next === null) el.removeAttribute(key)
        else if (next !== el.getAttribute(key)) el.setAttribute(key, next)
        return valid
      }, pointBySvg.get(el.ownerSVGElement))
    }
  }
  return (state, errors) => {
    const results = new Map()
    for (const { compiled, apply, label } of effects) {
      if (!results.has(compiled)) results.set(compiled, evaluateExpr(compiled, { state }))
      const result = results.get(compiled)
      if (!apply(result.ok ? result.value : undefined)) errors.push(label + ' 结果不可用')
    }
    for (const paint of transforms) paint()
  }
}

/** Mount once per settled iframe document. Untagged HTML retains native behavior. */
export function mountHtmlElements(body, { publish, report }) {
  const elements = Array.from(body.querySelectorAll(EXTENSIONS))
  const overflow = () => report(['HTML 扩展数量超过 ' + LIMITS.nodes + ' 个'])
  if (elements.length > LIMITS.nodes) { overflow(); return }
  const issues = []
  const warn = message => { issues.push(message) }
  const html = tag => elements.filter(el => el.namespaceURI === HTML && el.localName === tag)
  for (const el of html('mi-slider')) {
    if (isName(el.getAttribute('name'))) expandSlider(el)
    else warn('mi-slider 需要有效的 name')
  }
  const controller = new AbortController()
  const listen = (el, event, callback) => el.addEventListener(event, callback, { signal: controller.signal })
  const dispose = () => controller.abort()
  const repaint = bindRangePaint(body, listen, LIMITS.nodes)
  if (!elements.length) return dispose
  const groups = htmlControls(body)
  const count = new Set([...elements, ...Array.from(groups.values()).flat().filter(el => !el.closest('mi-slider'))]).size
  if (count > LIMITS.nodes) { overflow(); return dispose }

  const initial = {}
  let state
  let revision = 0
  function declare(name, value) {
    if (!isName(name) || Object.hasOwn(initial, name)) { warn('局部状态名称无效或重复'); return false }
    if (value !== null && !scalar(value) && !Array.isArray(value)) { warn(name + ' 初值无效'); return false }
    initial[name] = value
    return true
  }
  const restores = []
  const inputs = new Map()
  for (const [name, group] of groups) {
    if (group.length > 1 && !group.every(el => el.type === 'radio')) { warn('同名控件仅限单选组'); continue }
    if (!declare(name, readControl(group))) continue
    for (const el of group) {
      const key = el.type === 'checkbox' || el.type === 'radio' ? 'checked' : 'value'
      const value = el[key]
      restores.push(() => { el[key] = value })
      inputs.set(el, group)
    }
  }
  const points = []
  const pointBySvg = new Map()
  for (const el of elements.filter(el => el.hasAttribute('mi-drag'))) {
    const point = el.namespaceURI === SVG && el.localName === 'circle' && draggableCircle(el, listen, update)
    const svg = el.ownerSVGElement
    const sole = !pointBySvg.has(svg)
    pointBySvg.set(svg, null)
    if (!point) warn('mi-drag 需要带 viewBox 的 SVG 圆形')
    else if (declare(point.name, point.start)) {
      points.push(point)
      if (sole) pointBySvg.set(svg, point.name)
    }
  }
  const targets = elements.filter(el => el.namespaceURI === HTML && el.matches(COMPONENTS))
  const artwork = new Map()
  const nodes = targets.map(el => component(el, declare, artwork))
  for (const el of html('mi-calc')) {
    const props = attributes(el, ['name', 'expr'])
    if (!isName(props.name)) warn('mi-calc 名称无效')
    else nodes.push({ type: 'derive', props })
  }
  const checked = validateAst({ state: initial, root: { type: 'column', props: {}, children: nodes } })
  if (!checked.ok) { report([...issues, ...checked.errors]); return dispose }
  issues.push(...checked.diagnostics)
  const slots = []
  for (const [i, el] of targets.entries()) {
    const item = checked.ast.root.children[i]
    if (item?.degraded || !publish) {
      if (!publish) warn('当前宿主不支持图表嵌入')
      el.textContent = nodes[i].fallback || '此处内容暂不可用'
    } else {
      el.replaceChildren()
      slots.push({ el, item })
    }
  }
  const paint = compileEffects(elements, warn, pointBySvg)
  function sync(extra = []) {
    if (controller.signal.aborted) return
    const derived = deriveState(checked.derivePlan, state)
    const errors = [...issues, ...extra]
    if (derived.errors) errors.push(derived.errors + ' 项计算未完成')
    for (const point of points) point.paint(state[point.name])
    paint(derived.state, errors)
    report(errors)
    if (slots.length) publish({ slots, artwork, scopedState: derived.state, revision, setState })
  }
  function setState(change) {
    if (controller.signal.aborted) return
    const next = change(state)
    if (next !== state) { state = next; sync() }
  }
  function update(key, value) {
    if (Object.is(state[key], value)) return
    const next = writeStatePath(state, key, value)
    if (next === state) { sync([key + ' 输入无效或超出预算']); return }
    state = next
    sync()
  }
  function onChange(event) {
    // Only the original named controls participate. Portal inputs have their own handlers.
    const group = inputs.get(event.target)
    if (group) update(group[0].name, readControl(group))
  }
  function onClick(event) {
    const button = event.target.closest('button[type=reset],input[type=reset]')
    if (!button || button.disabled) return
    for (const restore of restores) restore()
    repaint?.()
    state = initial
    revision++
    sync()
  }
  state = initial
  listen(body, 'input', onChange)
  listen(body, 'change', onChange)
  listen(body, 'click', onClick)
  for (const point of points) point.mount()
  sync()
  return dispose
}
