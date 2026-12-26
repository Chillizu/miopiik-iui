/**
 * IUI AST v1（实验层）：有限的受信组件 + 任意组合 + 局部状态绑定。
 *
 * 设计边界：
 *  - 模型/示例只产出**结构**（组件树 + 属性 + 状态初值 + 声明式绑定），不产出 CSS/JS；
 *  - 组件类型必须在 REGISTRY 白名单内，未知类型→所在子树降级为 fallback 文本；
 *  - 绑定只允许 `$state.<key>` 与 `$data.<key>` 两种形式，不做表达式求值；
 *  - 本地交互控件（segmented/toggle/slider/input）只**写** $state；when/filter 只**读** $state，
 *    一切交互停留在浏览器内，外部动作仍归口工具面；
 *  - 预算（节点数/深度/数据量）在这里统一拒绝，由调用方决定降级策略。
 */

import { EXPR_LIMITS, compileExpr, evaluateExpr } from './iui-expr.js'

export const IUI_VERSION = 'iui/1'

export const REGISTRY = Object.freeze({
  text: { props: { text: 'string' }, children: false },
  metric: { props: { label: 'string', value: 'value', unit: 'string?', note: 'string?', delta: 'string?', caption: 'string?', tone: 'string?' }, children: false },
  row: { props: { gap: 'number?' }, children: true },
  column: { props: { gap: 'number?' }, children: true },
  card: { props: { title: 'string?', subtitle: 'string?', gap: 'number?', span: 'number?', align: 'string?' }, children: true },
  grid: { props: { columns: 'number?', gap: 'number?', align: 'string?' }, children: true },
  table: { props: { columns: 'value', rows: 'value', caption: 'string?', filter: 'string?' }, children: false },
  // 行内原语：与文字同处一行，顺序即 AST 顺序（不是另开卡片）
  paragraph: { props: { gap: 'number?' }, children: true },
  badge: { props: { text: 'string', tone: 'string?' }, children: false },
  icon: { props: { name: 'string', label: 'string?' }, children: false },
  emphasis: { props: { text: 'string', strong: 'boolean?' }, children: false },
  code: { props: { text: 'string' }, children: false },
  link: { props: { text: 'string', href: 'string' }, children: false },
  // 块级反馈原语
  callout: { props: { tone: 'string?', title: 'string?', text: 'string?' }, children: true },
  progress: { props: { label: 'string?', value: 'value', max: 'value?', tone: 'string?' }, children: false },
  empty: { props: { text: 'string?', title: 'string?', description: 'string?', icon: 'string?' }, children: false },
  chart: { props: { kind: 'string', series: 'value', source: 'string?', title: 'string?', domain: 'value?', xScale: 'string?', xUnit: 'string?', yUnit: 'string?', cursor: 'value?', scrub: 'string?', play: 'number?', bind: 'string?', marks: 'value?' }, children: false },
  views: { props: { label: 'string?', bind: 'string?' }, children: true },
  drawing: { props: { width: 'number', height: 'number', label: 'string', bind: 'string?' }, children: true },
  view: { props: { label: 'string', caption: 'string?', value: 'value?' }, children: true },
  repeat: { props: { items: 'value' }, children: true },
  rect: { props: { x: 'number', y: 'number', at: 'value?', width: 'number', height: 'number', rx: 'number?', fill: 'string?', stroke: 'string?', strokeWidth: 'number?', opacity: 'number?' }, children: false },
  circle: { props: { cx: 'number', cy: 'number', at: 'value?', drag: 'string?', r: 'number', fill: 'string?', stroke: 'string?', strokeWidth: 'number?', opacity: 'number?' }, children: false },
  line: { props: { x1: 'number', y1: 'number', x2: 'number', y2: 'number', from: 'value?', to: 'value?', stroke: 'string?', strokeWidth: 'number?', strokeDasharray: 'string?', opacity: 'number?' }, children: false },
  path: { props: { d: 'string', points: 'value?', fill: 'string?', stroke: 'string?', strokeWidth: 'number?', opacity: 'number?' }, children: false },
  label: { props: { x: 'number', y: 'number', at: 'value?', dx: 'number?', dy: 'number?', text: 'value', fill: 'string?', size: 'number?', align: 'string?', opacity: 'number?' }, children: false },
  segmented: { props: { label: 'string?', options: 'value', bind: 'string' }, children: false },
  divider: { props: { label: 'string?' }, children: false },
  // 本地交互控件：只写 $state，与 segmented 同一模型，不产生消息/工具调用
  toggle: { props: { label: 'string?', bind: 'string' }, children: false },
  slider: { props: { label: 'string?', bind: 'string', min: 'number?', max: 'number?', step: 'number?', play: 'number?', unit: 'string?' }, children: false },
  input: { props: { label: 'string?', bind: 'string', placeholder: 'string?' }, children: false },
  // 派生状态、折叠和动作。只有 copy 接触宿主剪贴板。
  derive: { props: { name: 'string', expr: 'string' }, children: false },
  details: { props: { label: 'string', tone: 'string?' }, children: true },
  button: { props: { label: 'string', action: 'string', bind: 'string?', value: 'value', min: 'number?', max: 'number?', done: 'string?', unsupported: 'string?' }, children: false },
  // 过程与清单：steps 只接受 step 子节点（与 paragraph 只接受行内组件同一校验模式）
  steps: { props: {}, children: true },
  step: { props: { title: 'string', note: 'string?', tone: 'string?' }, children: false },
  // 结构图形：lane 是显式列，散装 node 由解析层汇成首列；edge 是唯一的方向性原语
  diagram: { props: { title: 'string?', source: 'string?' }, children: true },
  lane: { props: { label: 'string?' }, children: true },
  node: { props: { id: 'string', label: 'string', tone: 'string?', note: 'string?' }, children: false },
  edge: { props: { from: 'string', to: 'string', label: 'string?', kind: 'string?' }, children: false },
})

export const LIMITS = Object.freeze({ nodes: 120, depth: 6, series: 60, options: 6, text: 2000, stateBytes: 16384, diagramLanes: 6, diagramNodes: 24, diagramEdges: 24, derive: 64, drawingShapes: 64 })

/** 行内原语：paragraph 只接受这些子节点，保证"同一行文字混排"的语义。 */
export const INLINE_TYPES = Object.freeze(['text', 'badge', 'icon', 'emphasis', 'code', 'link'])
export const TONES = Object.freeze(['neutral', 'success', 'warning', 'danger', 'info', 'accent'])
export const ICONS = Object.freeze(['check', 'alert', 'dot', 'arrow-right', 'spark', 'chart', 'layers', 'shield', 'clock', 'inbox', 'info'])

const BIND = /^\$(state|data)\.([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*)$/u
const RESERVED = new Set(['__proto__', 'prototype', 'constructor'])
const STATE_ARRAY_ITEMS = 128
const STATE_DEPTH = 8
const STATE_KEY_LENGTH = 64

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** 只允许 `$state.x` / `$data.x`，其余原样返回。 */
export function readBinding(value) {
  if (typeof value !== 'string') return { literal: value }
  const match = BIND.exec(value)
  return match === null || match[2].split('.').some((part) => RESERVED.has(part)) ? { literal: value } : { scope: match[1], key: match[2] }
}

/** 解析绑定到实际值（无表达式、无函数）。 */
export function resolveValue(value, scope) {
  const binding = readBinding(value)
  if (binding.scope === undefined) return binding.literal
  // 只按点号取属性，不求值、不调用函数
  let cursor = scope[binding.scope]
  for (const part of binding.key.split('.')) {
    if (cursor === null || typeof cursor !== 'object') return undefined
    cursor = cursor[part]
  }
  return cursor
}

function chartCoordinate(value, unit) {
  if (typeof value !== 'string' || value.length > 100) return value
  const trimmed = value.trim()
  const coordinate = typeof unit === 'string' && unit.length <= 16 && unit !== '' && !unit.startsWith('$') && trimmed.endsWith(unit)
    ? trimmed.slice(0, -unit.length).trim()
    : trimmed
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/u.test(coordinate) ? Number(coordinate) : value
}

/**
 * 把受信图表输入统一变成 [标签, 数值] 点列。
 * 模型常给数字数组、[label,value] 数组或 {label,value}；三种都受限解析，不用表达式。
 */
export function chartMatrix(series, xScale, xUnit) {
  if (!Array.isArray(series) || series.length === 0 || series.length > LIMITS.series) return null
  const rows = []
  for (let i = 0; i < series.length; i += 1) {
    const item = series[i]
    if (xScale === 'linear') {
      if (!Array.isArray(item) || item.length !== 2) return null
      const [rawX, y] = item
      const x = chartCoordinate(rawX, xUnit)
      if (!Number.isFinite(x) || !Number.isFinite(y) || (i > 0 && x < rows[i - 1][0])) return null
      rows.push([x, y])
      continue
    }
    let label = String(i + 1)
    let raw
    if (typeof item === 'number') raw = item
    else if (Array.isArray(item) && item.length === 2) {
      label = String(item[0])
      raw = item[1]
    } else if (isRecord(item)) {
      label = String(item.label ?? i + 1)
      raw = item.value
    } else return null
    const value = typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '')
      ? Number(raw)
      : NaN
    if (!Number.isFinite(value) || label.length > 100) return null
    rows.push([label, value])
  }
  return rows
}

/** 将同一数值横轴上的多组数据分别归一化，沿用单图的点数上限。 */
export function chartTraces(series, xUnit) {
  if (!Array.isArray(series) || series.length === 0 || series.length > 4) return null
  const traces = []
  const labels = new Set()
  let points = 0
  for (const entry of series) {
    if (!Array.isArray(entry) || entry.length !== 2) return null
    const [rawLabel, pairs] = entry
    if (typeof rawLabel !== 'string' || rawLabel.length > 100 || !Array.isArray(pairs) || pairs.length < 2) return null
    const label = rawLabel.trim()
    if (label === '' || labels.has(label)) return null
    points += pairs.length
    if (points > LIMITS.series || pairs.some((pair) => !Array.isArray(pair) || pair.length !== 2)) return null
    const rows = chartMatrix(pairs, 'linear', xUnit)
    if (rows === null || rows.at(-1)[0] <= rows[0][0]) return null
    labels.add(label)
    traces.push({ label, rows })
  }
  return traces
}

/** 归一化数值横轴上的时间节点。 */
export function chartMarks(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 6) return null
  const marks = []
  let previous = -Infinity
  for (const mark of value) {
    if (!Array.isArray(mark) || mark.length !== 2) return null
    const [x, rawLabel] = mark
    if (!Number.isFinite(x) || x <= previous || typeof rawLabel !== 'string' || rawLabel.length > 64) return null
    const label = rawLabel.trim()
    if (label === '') return null
    marks.push([x, label])
    previous = x
  }
  return marks
}

/** Normalize bounded interval rows into stable lanes and chronological intervals. */
export function chartIntervals(series, domain) {
  if (!Array.isArray(series) || series.length < 1 || series.length > LIMITS.series) return null
  let min = Infinity
  let max = -Infinity
  const lanes = []
  const byLabel = new Map()
  for (const row of series) {
    if (!Array.isArray(row) || (row.length !== 4 && row.length !== 5)) return null
    const [rawLane, rawStart, rawEnd, rawLabel, tone] = row
    const start = chartCoordinate(rawStart)
    const end = chartCoordinate(rawEnd)
    if (typeof rawLane !== 'string' || typeof rawLabel !== 'string'
      || rawLane.trim() === '' || rawLane.trim().length > 100
      || rawLabel.trim() === '' || rawLabel.trim().length > 100
      || !Number.isFinite(start) || !Number.isFinite(end) || start >= end
      || (tone !== undefined && !TONES.includes(tone))) return null
    min = Math.min(min, start)
    max = Math.max(max, end)
    const label = rawLane.trim()
    let lane = byLabel.get(label)
    if (lane === undefined) {
      if (lanes.length >= 8) return null
      lane = { label, intervals: [] }
      byLabel.set(label, lane)
      lanes.push(lane)
    }
    lane.intervals.push({ start, end, label: rawLabel.trim(), ...(tone === undefined ? {} : { tone }) })
  }
  if (domain !== undefined) {
    if (!Array.isArray(domain) || domain.length !== 2 || !Number.isFinite(domain[0]) || !Number.isFinite(domain[1])
      || domain[0] >= domain[1] || !Number.isFinite(domain[1] - domain[0])) return null
    min = Math.min(min, domain[0])
    max = Math.max(max, domain[1])
  }
  if (!Number.isFinite(max - min) || max <= min) return null
  for (const lane of lanes) {
    lane.intervals.sort((a, b) => a.start - b.start || a.end - b.end)
  }
  return { min, max, lanes }
}

/** Inline datasets use the same bounded expression grammar as derive. */
function compileDataset(value) {
  if (typeof value !== 'string' || readBinding(value).scope !== undefined) return null
  const compiled = compileExpr(value)
  return compiled.ok ? compiled : null
}

const READOUT_FIELDS = { text: ['text'], metric: ['value', 'delta'], progress: ['value', 'max'] }

/** Readout expressions are state-only; other strings retain their existing interpretation. */
function compileReadoutExpression(value) {
  if (typeof value !== 'string' || !value.includes('$state.')) return null
  const compiled = compileDataset(value)
  return compiled !== null && compiled.refs.length > 0 && compiled.refs.every((ref) => ref.scope === 'state') ? compiled : null
}

function hasDistinctViewValues(panes) {
  const values = panes.map((pane) => pane.props?.value)
  return !values.includes(undefined) && new Set(values).size === values.length
}

function isSafeViewValue(value) {
  return (value === null || typeof value !== 'object') && fitsStateBudget(value)
}

/** 本地状态也是来自模型的 JSON；避免超大对象和原型属性污染。 */
function stateSafe(value, depth = 0, budget = { remaining: LIMITS.stateBytes }) {
  // 每个值和键至少占一个字符，先限制遍历，再对有限结果计算序列化体积。
  budget.remaining -= typeof value === 'string' ? value.length + 1 : 1
  if (depth > STATE_DEPTH || budget.remaining < 0) return false
  if (value === null || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value === 'string') return value.length <= LIMITS.text
  if (Array.isArray(value)) return value.length <= STATE_ARRAY_ITEMS && value.every((item) => stateSafe(item, depth + 1, budget))
  if (!isRecord(value)) return false
  const keys = Object.keys(value)
  return keys.length <= 64 && keys.every((key) => {
    budget.remaining -= key.length + 1
    return key.length <= STATE_KEY_LENGTH && !RESERVED.has(key) && stateSafe(value[key], depth + 1, budget)
  })
}

function fitsStateBudget(value) {
  try {
    return stateSafe(value) && JSON.stringify(value).length <= LIMITS.stateBytes
  } catch {
    return false
  }
}

/** 本地写入只复制目标分支，保留原状态直到新值通过完整状态预算。 */
export function writeStatePath(source, path, value) {
  if (!isRecord(source) || typeof path !== 'string' || path.length > STATE_DEPTH * (STATE_KEY_LENGTH + 1)) return source
  const parts = path.split('.')
  if (parts.length > STATE_DEPTH || parts.some((part) => part.length > STATE_KEY_LENGTH || !/^[A-Za-z0-9_]+$/u.test(part) || RESERVED.has(part))) return source

  const updated = { ...source }
  let container = updated
  for (const [index, part] of parts.entries()) {
    if (Array.isArray(container)) {
      // 数组只允许替换或追加有效索引，不能写 length 或制造稀疏数组。
      if (!/^(0|[1-9]\d*)$/u.test(part) || Number(part) >= STATE_ARRAY_ITEMS || Number(part) > container.length) return source
    }
    if (index === parts.length - 1) {
      if (Object.hasOwn(container, part) && Object.is(container[part], value)) return source
      container[part] = value
    } else {
      const child = Object.hasOwn(container, part) ? container[part] : undefined
      container[part] = Array.isArray(child) ? [...child] : isRecord(child) ? { ...child } : {}
      container = container[part]
    }
  }
  return fitsStateBudget(updated) ? updated : source
}

/** 任意组件都可携带的通用属性：显隐（when/is）与语义重要程度（weight）。 */
export const UNIVERSAL_PROPS = Object.freeze(['when', 'is', 'weight'])
export const WEIGHTS = Object.freeze(['primary', 'secondary', 'optional'])
export const DENSITIES = Object.freeze(['inline', 'compact', 'panel', 'auto'])
const DERIVE_NAME = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/u
const MAX_COPY_BUTTONS = 4

const DRAWING_SHAPES = new Set(['rect', 'circle', 'line', 'path', 'label'])
const DRAWING_MAX_SHAPES = LIMITS.drawingShapes
const DRAWING_MAX_VIEWS = 6
const DRAWING_COLOR = new Set(['text', 'muted', 'border', 'surface', 'accent', 'neutral', 'success', 'warning', 'danger', 'info', 'none'])
const DRAWING_ALIGN = new Map([['start', 'start'], ['middle', 'middle'], ['end', 'end'], ['left', 'start'], ['center', 'middle'], ['right', 'end']])
const DRAWING_STATIC = new Set(['d', 'align', 'strokeDasharray'])
const DRAWING_POINT_INPUTS = new Set(['at', 'from', 'to', 'points', 'dx', 'dy'])
const DRAWING_POINT_LIMIT = 32
const DRAWING_POINT_PROBE = Object.freeze([0, 0])
const DRAWING_AXIS = [-2048, 2048]
const DRAWING_VIEWPORT = [24, 1024]
const DRAWING_LENGTH = [0.1, 2048]
const DRAWING_NUMERIC_LIMITS = { width: [0, 2048], height: [0, 2048], r: DRAWING_LENGTH, rx: [0, 1024], size: [8, 64], strokeWidth: [0, 24], opacity: [0, 1] }
const DRAWING_PATH_ARITY = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }
const DRAWING_PATH_TOKEN = /[MmLlHhVvCcSsQqTtAaZz]|[+-]?(?:[0-9]*\.[0-9]+|[0-9]+\.?)(?:[Ee][+-]?[0-9]+)?|[ ,\t\r\n]+/gu

function boundedDrawingNumber(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function normalizeDrawingPath(value) {
  if (typeof value !== 'string' || value.length > 1400) return null
  const tokens = []
  let cursor = 0
  let command = null
  let remaining = 0
  let awaitingGroup = false
  let segments = 0
  for (const match of value.matchAll(DRAWING_PATH_TOKEN)) {
    if (match.index !== cursor) return null
    const token = match[0]
    cursor += token.length
    if (/^[ ,\t\r\n]/u.test(token)) continue
    tokens.push(token)
    const upper = token.toUpperCase()
    if (Object.hasOwn(DRAWING_PATH_ARITY, upper)) {
      if (remaining !== 0 || awaitingGroup || (command === null && upper !== 'M')) return null
      command = upper
      awaitingGroup = upper !== 'Z'
      if (upper === 'Z') segments += 1
    } else {
      if (command === null || command === 'Z') return null
      const arity = DRAWING_PATH_ARITY[command]
      if (remaining === 0) remaining = arity
      const position = arity - remaining
      const number = Number(token)
      if (!boundedDrawingNumber(number, ...DRAWING_AXIS)) return null
      if (command === 'A' && ((position < 2 && number < 0) || ((position === 3 || position === 4) && token !== '0' && token !== '1'))) return null
      remaining -= 1
      if (remaining === 0) {
        awaitingGroup = false
        segments += 1
      }
    }
    if (segments > 96) return null
  }
  return cursor === value.length && remaining === 0 && !awaitingGroup && segments > 0 ? tokens.join(' ') : null
}

function drawingAttribute(type, key, value) {
  if (key === 'd') return normalizeDrawingPath(value)
  if (key === 'fill' || key === 'stroke') return DRAWING_COLOR.has(value) ? value : null
  if (key === 'align') return DRAWING_ALIGN.get(value) ?? null
  if (key === 'strokeDasharray') {
    if (typeof value !== 'string' || value.length > 80) return null
    const lengths = value.trim().split(/[\s,]+/u)
    if (lengths.length > 8 || lengths.some((part) => !/^(?:\d+(?:\.\d*)?|\.\d+)$/u.test(part) || !boundedDrawingNumber(Number(part), 0, 128))) return null
    return lengths.map(Number).join(' ')
  }
  if (key === 'label' || key === 'text' || key === 'caption') {
    if (key === 'text' && typeof value === 'number' && Number.isFinite(value)) return String(value)
    const maxLength = key === 'caption' ? 280 : type === 'view' ? 48 : 180
    return typeof value === 'string' && value.trim() !== '' && value.length <= maxLength ? value : null
  }
  const limits = type === 'drawing' ? DRAWING_VIEWPORT : DRAWING_NUMERIC_LIMITS[key] ?? DRAWING_AXIS
  return boundedDrawingNumber(value, ...limits) ? value : null
}

function drawingPoint(value) {
  return Array.isArray(value) && value.length === 2
    && boundedDrawingNumber(value[0], ...DRAWING_AXIS) && boundedDrawingNumber(value[1], ...DRAWING_AXIS)
}

/** Resolve a position once, then pass ordinary geometry through the same SVG limits. */
function expandDrawingPoints(type, props, resolve, inlineValue) {
  if (props.at === undefined && props.from === undefined && props.to === undefined
    && props.points === undefined && props.dx === undefined && props.dy === undefined) return props
  const read = (key, probe) => {
    const value = props[key]
    if (readBinding(value).scope !== undefined) return resolve === null ? probe : resolve(value)
    if (typeof value !== 'string') return value
    const calculated = inlineValue?.(key, value)
    if (calculated === undefined) return value
    return resolve === null ? probe : calculated
  }
  if (type === 'line') {
    if (props.from === undefined && props.to === undefined) return props
    if (props.x1 !== undefined || props.y1 !== undefined || props.x2 !== undefined || props.y2 !== undefined) return null
    const from = read('from', DRAWING_POINT_PROBE)
    const to = read('to', DRAWING_POINT_PROBE)
    return drawingPoint(from) && drawingPoint(to) ? { ...props, x1: from[0], y1: from[1], x2: to[0], y2: to[1] } : null
  }
  if (type === 'path') {
    if (props.points === undefined) return props
    if (props.d !== undefined) return null
    const points = read('points', [DRAWING_POINT_PROBE, DRAWING_POINT_PROBE])
    if (!Array.isArray(points) || points.length < 2 || points.length > DRAWING_POINT_LIMIT) return null
    const commands = []
    for (const [index, point] of points.entries()) {
      if (!drawingPoint(point)) return null
      commands.push(`${index === 0 ? 'M' : 'L'} ${point[0]} ${point[1]}`)
    }
    return { ...props, d: commands.join(' ') }
  }
  if (type === 'rect' || type === 'circle' || type === 'label') {
    const hasOffset = type === 'label' && (props.dx !== undefined || props.dy !== undefined)
    if (props.at === undefined) return hasOffset ? null : props
    const [x, y] = type === 'circle' ? ['cx', 'cy'] : ['x', 'y']
    if (props[x] !== undefined || props[y] !== undefined) return null
    const at = read('at', DRAWING_POINT_PROBE)
    const dx = hasOffset && props.dx !== undefined ? read('dx', 0) : 0
    const dy = hasOffset && props.dy !== undefined ? read('dy', 0) : 0
    if (!drawingPoint(at) || !boundedDrawingNumber(dx, ...DRAWING_AXIS) || !boundedDrawingNumber(dy, ...DRAWING_AXIS)) return null
    return { ...props, [x]: at[0] + dx, [y]: at[1] + dy }
  }
  return props
}

/** SVG props are allowlisted and revalidated after resolving local values. */
export function drawingProps(type, props, resolve = null, inlineValue = null) {
  if (type !== 'drawing' && type !== 'view' && !DRAWING_SHAPES.has(type)) return null
  const expanded = expandDrawingPoints(type, props ?? {}, resolve, inlineValue)
  if (expanded === null) return null
  const safe = {}
  for (const [key, rule] of Object.entries(REGISTRY[type].props)) {
    if (type === 'drawing' && key === 'bind' || type === 'circle' && key === 'drag') continue
    if (DRAWING_POINT_INPUTS.has(key) || (type === 'view' && key === 'value')) continue
    let value = expanded[key]
    if (value === undefined && rule.endsWith('?')) continue
    const canBind = !DRAWING_STATIC.has(key) && (type !== 'drawing' || key === 'label')
    const bound = canBind && readBinding(value).scope !== undefined
    if (bound) {
      if (resolve === null) {
        safe[key] = value
        continue
      }
      value = resolve(value)
    }
    const canCalculate = DRAWING_SHAPES.has(type) && (rule.startsWith('number')
      || (type === 'label' && key === 'text') || key === 'fill' || key === 'stroke')
    const calculated = !bound && canCalculate && typeof value === 'string'
      ? inlineValue?.(key, value)
      : undefined
    const normalized = calculated !== undefined && resolve === null
      ? value
      : drawingAttribute(type, key, calculated === undefined ? value : calculated)
    if (normalized === null && type === 'view' && key === 'caption' && (bound || typeof value === 'string' && value.trim() === '')) continue
    if (normalized === null) return null
    safe[key] = normalized
  }
  return safe
}
const LOCAL_BUTTON_ACTIONS = Object.freeze(['set', 'append', 'pop', 'reset'])
const DEFAULT_APPEND_LIMIT = 32

/** The next value of a local binding. Undefined means there is no valid transition. */
export function localActionValue(state, initialState, props, value) {
  if (props.action === 'set') return value
  if (props.action === 'reset') return resolveValue(props.bind, { state: initialState })
  const current = resolveValue(props.bind, { state })
  if (!Array.isArray(current)) return undefined
  if (props.action === 'append' && value !== undefined && current.length < (props.max ?? DEFAULT_APPEND_LIMIT)) return [...current, value]
  if (props.action === 'pop' && current.length > (props.min ?? 0)) return current.slice(0, -1)
  return undefined
}

/** 在通过结构校验的节点中检测派生路径冲突和循环。 */
function deriveNamesConflict(a, b) {
  return a === b || a.startsWith(b + '.') || b.startsWith(a + '.')
}

function deriveGuardsDisjoint(left = [], right = []) {
  return left.some((a) => right.some((b) => a.path === b.path && a.value !== b.value))
}

function orderDerives(entries) {
  const deps = new Map()
  for (const entry of entries) {
    const set = new Set()
    for (const ref of entry.compiled.refs) {
      if (ref.scope !== 'state') continue
      for (const target of entries) {
        if (ref.key === target.name || ref.key.startsWith(target.name + '.')) set.add(target.index)
      }
    }
    deps.set(entry.index, set)
  }
  const color = new Map()
  const stack = []
  const cyclic = new Set()
  const visit = (index) => {
    color.set(index, 1)
    stack.push(index)
    for (const next of deps.get(index) ?? []) {
      if (next === index) cyclic.add(index)
      else if (color.get(next) === 1) {
        const pos = stack.indexOf(next)
        if (pos >= 0) for (let at = pos; at < stack.length; at += 1) cyclic.add(stack[at])
      } else if (color.get(next) === undefined) visit(next)
    }
    stack.pop()
    color.set(index, 2)
  }
  for (const entry of entries) if (color.get(entry.index) === undefined) visit(entry.index)

  const active = entries.filter((entry) => !cyclic.has(entry.index))
  const waiting = new Map(active.map((entry) => [entry.index, { entry, count: 0, dependents: [] }]))
  for (const [index, item] of waiting) {
    for (const dependency of deps.get(index) ?? []) {
      const target = waiting.get(dependency)
      if (target === undefined) continue
      item.count += 1
      target.dependents.push(item)
    }
  }
  const ready = [...waiting.values()].filter((item) => item.count === 0)
  const ordered = []
  for (let cursor = 0; cursor < ready.length; cursor += 1) {
    const { entry, dependents } = ready[cursor]
    ordered.push({ name: entry.name, compiled: entry.compiled, index: entry.index })
    for (const dependent of dependents) {
      dependent.count -= 1
      if (dependent.count === 0) ready.push(dependent)
    }
  }
  return { ordered, cyclic }
}

/** Compile once, then reuse the order for the current selection. */
export function deriveState(plan, baseState) {
  const selected = selectDerivePlan(plan, baseState)
  let state = baseState
  let errors = selected.errors
  for (const { name, compiled } of selected.ordered) {
    const result = evaluateExpr(compiled, { state })
    const next = result.ok ? writeStatePath(state, name, result.value) : state
    if (next === state) errors += 1
    state = next
  }
  return { state, errors }
}

const derivePlanCache = new WeakMap()

/** Select guarded alternatives from the current base state and topologically order active derivations. */
export function selectDerivePlan(plan, state) {
  const cached = derivePlanCache.get(plan)
  const paths = cached?.paths ?? [...new Set(plan.flatMap((entry) => entry.guards?.map((guard) => guard.path) ?? []))]
  const values = paths.map((path) => resolveValue(`$state.${path}`, { state }))
  if (cached !== undefined && values.every((value, index) => value === cached.values[index])) return cached.result
  if (paths.length === 0) {
    const result = { ordered: plan, errors: 0 }
    derivePlanCache.set(plan, { paths, values, result })
    return result
  }
  const selection = new Map(paths.map((path, index) => [path, values[index]]))
  const active = plan.filter((entry) => entry.guards.every(({ path, value }) => selection.get(path) === value))
  const ordered = orderDerives(active)
  const result = { ordered: ordered.ordered.map(({ name, compiled }) => ({ name, compiled })), errors: ordered.cyclic.size }
  derivePlanCache.set(plan, { paths, values, result })
  return result
}

function planDerives(defs, bindPaths, state) {
  const rejected = new Map()
  const statePaths = Object.keys(state)
  const candidates = []
  for (const [index, def] of defs.entries()) {
    const { name, expr } = def.node.props
    const guards = Array.isArray(def.guards) ? def.guards : []
    const seenGuards = new Map()
    for (const guard of guards) {
      if (seenGuards.has(guard.path) && seenGuards.get(guard.path) !== guard.value) {
        rejected.set(index, 'derive.view 选择条件无法同时成立')
        break
      }
      seenGuards.set(guard.path, guard.value)
    }
    if (rejected.has(index)) continue
    if (typeof name !== 'string' || name.length > 200 || !DERIVE_NAME.test(name) || name.split('.').some((part) => RESERVED.has(part))) {
      rejected.set(index, 'derive.name 需要安全的点号路径')
    } else if (typeof expr !== 'string' || expr.trim() === '') {
      rejected.set(index, 'derive.expr 必填')
    } else if (expr.length > EXPR_LIMITS.chars) {
      rejected.set(index, `derive.expr 超过 ${EXPR_LIMITS.chars} 字符`)
    } else {
      const bindHit = bindPaths.find((path) => deriveNamesConflict(name, path))
      const stateHit = statePaths.find((path) => deriveNamesConflict(name, path))
      if (bindHit !== undefined) rejected.set(index, `derive.name 与控件绑定冲突：${bindHit}`)
      else if (stateHit !== undefined) rejected.set(index, `derive.name 与初始 state 冲突：${stateHit}`)
      else {
        const compiled = compileExpr(expr)
        if (!compiled.ok) rejected.set(index, `derive.expr 不合法：${compiled.error}`)
        else candidates.push({ index, name, compiled, guards })
      }
    }
  }

  const accepted = []
  for (const candidate of candidates) {
    const collision = accepted.find((prior) => deriveNamesConflict(candidate.name, prior.name)
      && !deriveGuardsDisjoint(candidate.guards, prior.guards))
    if (collision !== undefined) rejected.set(candidate.index, candidate.name === collision.name
      ? `derive.name 重复：${candidate.name}`
      : `derive.name 与派生路径冲突：${collision.name}`)
    else accepted.push(candidate)
  }
  const staticEntries = accepted.filter((entry) => entry.guards.length === 0)
  const staticOrder = orderDerives(staticEntries)
  for (const index of staticOrder.cyclic) rejected.set(index, `derive 循环引用：${defs[index].node.props.name}`)
  const eligible = accepted.filter((entry) => !rejected.has(entry.index))
  for (const entry of eligible.slice(LIMITS.derive)) rejected.set(entry.index, `derive 最多 ${LIMITS.derive} 个`)
  const plan = eligible.slice(0, LIMITS.derive)
  if (plan.some((entry) => entry.guards.length > 0)) return { ordered: plan, rejected }
  const ordered = staticOrder.ordered.length === plan.length ? staticOrder.ordered : orderDerives(plan).ordered
  return { ordered: ordered.map(({ name, compiled }) => ({ name, compiled })), rejected }
}

/**
 * 校验并规范化一棵 AST（**局部容错**）。
 *
 * 规则：
 *  - 根节点不合法 / 深度或节点预算超限 → 整份拒绝（安全边界，不尝试修复）；
 *  - 子节点不合法 → 只把该子树替换成 fallback 文本节点，兄弟与父布局保留；
 *  - 未知组件、props 不合法、subtree 预算越界都走同一条降级路径。
 *
 * @returns {{ok:true, ast, derivePlan:Array, errors:string[], degraded:number} | {ok:false, errors:string[], fallback:string}}
 */
export function validateAst(input) {
  const fatal = []
  const diagnostics = []
  let nodes = 0
  let degraded = 0
  let copyButtons = 0
  const derives = []
  const bindPaths = []
  const fallback = typeof input?.fallback === 'string' ? input.fallback : ''
  const state = input?.state ?? {}
  if (!isRecord(state) || !fitsStateBudget(state)) {
    return { ok: false, errors: ['state 超过容量预算或包含不安全属性'], fallback }
  }
  // 根级 density：安全枚举，非法值整份拒绝（根属性 fail-closed）
  const density = input?.density === undefined || input?.density === null || input?.density === '' ? 'panel' : input.density
  if (!DENSITIES.includes(density)) {
    return { ok: false, errors: [`density 只能是 ${DENSITIES.join('/')}`], fallback }
  }

  const failNode = (node, path, reason) => {
    degraded += 1
    diagnostics.push(`${path}: ${reason}`)
    const text = typeof node?.fallback === 'string' ? node.fallback.slice(0, LIMITS.text) : ''
    return { id: `${path}-degraded`, type: 'text', props: { text }, children: [], degraded: true }
  }

  const walk = (node, depth, path, parentType, parentBoundDrawing = false, deriveGuards = [], viewport = null) => {
    if (depth > LIMITS.depth) {
      fatal.push(`${path} 超过最大深度 ${LIMITS.depth}`)
      return null
    }
    nodes += 1
    if (nodes > LIMITS.nodes) {
      fatal.push(`节点数超过 ${LIMITS.nodes}`)
      return null
    }
    if (!isRecord(node)) return failNode(node, path, '不是对象')
    if (node.type === 'text' && node.degraded === true) {
      const text = typeof node.props?.text === 'string' ? node.props.text.slice(0, LIMITS.text) : ''
      return { id: typeof node.id === 'string' ? node.id : path, type: 'text', props: { text }, children: [], degraded: true }
    }
    if (typeof node.type !== 'string') return failNode(node, path, '组件类型需要字符串')
    if (!Object.hasOwn(REGISTRY, node.type)) return failNode(node, path, `未知组件类型 ${node.type}`)
    const shape = DRAWING_SHAPES.has(node.type)
    if (parentType === 'drawing' && !shape && node.type !== 'view' && node.type !== 'repeat') return failNode(node, path, 'drawing 只接受图形原语、view 与 repeat')
    if (node.type === 'view' && parentType !== 'drawing' && parentType !== 'views') return failNode(node, path, 'view 需要直接放在 drawing 或 views 里')
    if (parentType === 'drawing-view' && !shape && node.type !== 'repeat') return failNode(node, path, 'drawing 的 view 只接受图形原语与 repeat')
    if (node.type === 'repeat' && parentType !== 'drawing' && parentType !== 'drawing-view') return failNode(node, path, 'repeat 需要直接放在 drawing 或其 view 里')
    if (shape && parentType !== 'drawing' && parentType !== 'drawing-view' && parentType !== 'repeat') return failNode(node, path, '图形原语需要放在 drawing、view 或 repeat 模板里')
    const spec = REGISTRY[node.type]
    if (spec.children && Array.isArray(node.children) && node.children.length > LIMITS.nodes - nodes) {
      fatal.push(`节点数超过 ${LIMITS.nodes}`)
      return null
    }
    let props = isRecord(node.props) ? node.props : {}
    if (props.weight !== undefined && !WEIGHTS.includes(props.weight)) {
      return failNode(node, path, 'weight 只能是 primary/secondary/optional')
    }
    let writesState = Object.hasOwn(spec.props, 'bind')
    if (node.type === 'button') writesState = LOCAL_BUTTON_ACTIONS.includes(props.action)
    if (node.type === 'views' || node.type === 'chart' || node.type === 'drawing') writesState = props.bind !== undefined
    const binding = writesState ? readBinding(props.bind) : null
    if (binding !== null && binding.scope !== 'state') return failNode(node, path, `${node.type} 需要 bind="$state.*"`)
    if (node.type === 'views') {
      const panes = node.children
      if (!Array.isArray(panes) || panes.length < 2 || panes.length > LIMITS.options || panes.some((pane) => pane?.type !== 'view')) {
        return failNode(node, path, `views 需要 2–${LIMITS.options} 个 view`)
      }
      if (props.label !== undefined && readBinding(props.label).scope === undefined && drawingAttribute('views', 'label', props.label) === null) {
        return failNode(node, path, 'views.label 需要简短文本或状态绑定')
      }
      if (binding !== null && !hasDistinctViewValues(panes)) {
        return failNode(node, path, '绑定状态的 views 需要为每个 view 指定不同的 value')
      }
      if (binding !== null) {
        const current = resolveValue(props.bind, { state })
        if (!panes.every((pane) => pane.props.value === current
          || writeStatePath(state, binding.key, pane.props.value) !== state)) {
          return failNode(node, path, 'views.bind 需要可写的 $state.* 路径')
        }
      }
    }
    if (node.type === 'drawing' && binding !== null) {
      const panes = (Array.isArray(node.children) ? node.children : []).filter((child) => child?.type === 'view')
      if (panes.length < 2 || panes.length > DRAWING_MAX_VIEWS || !hasDistinctViewValues(panes)
        || !panes.every((pane) => isSafeViewValue(pane.props.value))) {
        return failNode(node, path, '绑定状态的 drawing 需要 2–6 个含不同安全 value 的直接 view')
      }
      const current = resolveValue(props.bind, { state })
      if (!panes.every((pane) => Object.is(pane.props.value, current)
        || writeStatePath(state, binding.key, pane.props.value) !== state)) {
        return failNode(node, path, 'drawing.bind 需要可写的 $state.* 路径')
      }
    }
    if (node.type === 'view' && (parentType === 'views' || parentType === 'drawing' && parentBoundDrawing)) {
      const { value } = props
      if (value !== undefined && !isSafeViewValue(value)) {
        return failNode(node, path, 'view.value 需要安全的 JSON 标量')
      }
      if (parentType === 'views' && (!Array.isArray(node.children) || node.children.length === 0)
        && (typeof props.caption !== 'string' || props.caption.trim() === '')) {
        return failNode(node, path, 'views 的 view 需要正文或图注')
      }
    }
    if (node.type === 'segmented') {
      const options = props.options
      if (!Array.isArray(options) || options.length === 0 || options.length > LIMITS.options) {
        return failNode(node, path, `options 需要 1–${LIMITS.options} 项`)
      }
      for (const option of options) {
        if (!isRecord(option) || typeof option.label !== 'string' || option.label.trim() === '' || option.label.length > LIMITS.text
          || !Object.hasOwn(option, 'value') || !fitsStateBudget(option.value)) {
          return failNode(node, path, 'options 各项需要 label 和安全的 JSON value')
        }
      }
    }
    if (node.type === 'slider') {
      for (const key of ['min', 'max', 'step']) {
        if (props[key] !== undefined && (typeof props[key] !== 'number' || !Number.isFinite(props[key]))) {
          return failNode(node, path, `slider.${key} 需要数字`)
        }
      }
      if (typeof props.step === 'number' && props.step <= 0) return failNode(node, path, 'slider.step 需为正数')
      if (typeof props.min === 'number' && typeof props.max === 'number' && props.max <= props.min) {
        return failNode(node, path, 'slider.max 需大于 slider.min')
      }
      if (props.play !== undefined) {
        const min = props.min ?? 0
        const max = props.max ?? Math.max(100, min + 1)
        const step = props.step ?? 1
        if (typeof props.play !== 'number' || !Number.isFinite(props.play) || props.play < 0.5 || props.play > 60) {
          return failNode(node, path, 'slider.play 需要 0.5–60 秒的字面数字')
        }
        if (!Number.isFinite(max - min) || max <= min || (max - min) / step < 1 - Number.EPSILON * 2) {
          return failNode(node, path, 'slider.play 需要至少包含一个 step 的有限范围')
        }
      }
    }
    if (node.type === 'details') {
      if (typeof props.label !== 'string' || props.label.trim() === '') return failNode(node, path, 'details.label 必填')
      if (props.tone !== undefined && !TONES.includes(props.tone)) return failNode(node, path, `details.tone 只能是 ${TONES.join('/')}`)
    }
    if (node.type === 'button') {
      if (typeof props.label !== 'string' || props.label.trim() === '') return failNode(node, path, 'button.label 必填')
      if (props.action === 'copy') {
        if (props.value === undefined) return failNode(node, path, 'button.value 必填')
        copyButtons += 1
        if (copyButtons > MAX_COPY_BUTTONS) return failNode(node, path, `copy 按钮最多 ${MAX_COPY_BUTTONS} 个`)
        if (typeof props.value === 'string' && readBinding(props.value).scope === undefined) {
          if (props.value.length > LIMITS.text) return failNode(node, path, 'button.value 文本超限')
        } else if (props.value !== null && typeof props.value === 'object') {
          let bytes = Infinity
          try { bytes = JSON.stringify(props.value).length } catch { /* 循环输入拒绝 */ }
          if (bytes > LIMITS.stateBytes) return failNode(node, path, 'button.value 超出容量预算')
        }
      } else {
        if (!writesState) return failNode(node, path, 'button.action 需要 copy、set、append、pop 或 reset')
        if ((props.action === 'append' || props.action === 'set') && !fitsStateBudget(props.value)) {
          return failNode(node, path, 'button.value 需要安全的 JSON 值')
        }
        if (props.action === 'append' && props.max !== undefined
          && (!Number.isInteger(props.max) || props.max < 1 || props.max > STATE_ARRAY_ITEMS)) {
          return failNode(node, path, `button.max 需要 1–${STATE_ARRAY_ITEMS} 的整数`)
        }
        if (props.action === 'pop' && props.min !== undefined
          && (!Number.isInteger(props.min) || props.min < 0 || props.min >= STATE_ARRAY_ITEMS)) {
          return failNode(node, path, `button.min 需要 0–${STATE_ARRAY_ITEMS - 1} 的整数`)
        }
      }
    }
    if (node.type === 'steps') {
      const kids = Array.isArray(node.children) ? node.children : []
      if (kids.length === 0) return failNode(node, path, 'steps 至少需要一个 step')
      const bad = kids.find((child) => child === null || typeof child !== 'object' || child.type !== 'step')
      if (bad !== undefined) return failNode(node, path, 'steps 只接受 step 子节点')
    }
    if (node.type === 'step') {
      if (typeof props.title !== 'string' || props.title.trim() === '') return failNode(node, path, 'step.title 必填')
      if (props.tone !== undefined && !TONES.includes(props.tone)) return failNode(node, path, `step.tone 只能是 ${TONES.join('/')}`)
    }
    if (node.type === 'lane') {
      const kids = Array.isArray(node.children) ? node.children : []
      const bad = kids.find((child) => child === null || typeof child !== 'object' || child.type !== 'node')
      if (bad !== undefined) return failNode(node, path, 'lane 只接受 node 子节点')
      const count = kids.filter((child) => child.type === 'node').length
      if (count === 0 || count > 8) return failNode(node, path, 'lane 需要 1-8 个 node')
    }
    if (node.type === 'node' && (typeof props.label !== 'string' || props.label.trim() === '')) {
      return failNode(node, path, 'node.label 必填')
    }
    if (node.type === 'node' && props.tone !== undefined && !TONES.includes(props.tone)) {
      return failNode(node, path, `node.tone 只能是 ${TONES.join('/')}`)
    }
    if (node.type === 'edge') {
      if (typeof props.from !== 'string' || props.from === '' || typeof props.to !== 'string' || props.to === '') {
        return failNode(node, path, 'edge 需要 from/to')
      }
      if (props.kind !== undefined && !['solid', 'dashed'].includes(props.kind)) {
        return failNode(node, path, 'edge.kind 只能为 solid/dashed')
      }
    }
    if (node.type === 'diagram') {
      const kids = Array.isArray(node.children) ? node.children : []
      const badType = kids.find((child) => child === null || typeof child !== 'object' || !['lane', 'node', 'edge', 'text'].includes(child.type))
      if (badType !== undefined) return failNode(node, path, 'diagram 只接受 lane/node/edge 与注释文本')
      const lanes = kids.filter((child) => child.type === 'lane')
      const freeNodes = kids.filter((child) => child.type === 'node')
      const edges = kids.filter((child) => child.type === 'edge')
      // 先收幸存 id：坏 id / 重复 id 只降级该 node，图与其余内容保留
      const seen = new Set()
      const ids = new Set()
      const survivors = new Set()
      const markNode = (child) => {
        const id = child?.props?.id
        if (typeof id === 'string' && /^[A-Za-z_][A-Za-z0-9_-]{0,31}$/u.test(id) && !seen.has(id)) {
          seen.add(id)
          ids.add(id)
          survivors.add(child)
          return true
        }
        return false
      }
      freeNodes.forEach(markNode)
      for (const lane of lanes) for (const child of (Array.isArray(lane.children) ? lane.children : [])) if (typeof child === 'object' && child !== null && child.type === 'node') markNode(child)
      if (ids.size === 0) return failNode(node, path, 'diagram 至少需要一个 node')
      if (ids.size > LIMITS.diagramNodes) return failNode(node, path, `节点最多 ${LIMITS.diagramNodes} 个`)
      if (lanes.length + (freeNodes.length > 0 ? 1 : 0) > LIMITS.diagramLanes) return failNode(node, path, `泳道最多 ${LIMITS.diagramLanes} 列`)
      if (edges.length > LIMITS.diagramEdges) return failNode(node, path, `连线最多 ${LIMITS.diagramEdges} 条`)
      const brokenNode = (child) => failNode(child, `${path} node`, 'node.id 缺失、不安全或重复')
      const brokenEdge = (child) => failNode(child, `${path} edge`, `edge 引用未知节点：${String(child?.props?.from ?? '')} → ${String(child?.props?.to ?? '')}`)
      const rewrittenLanes = lanes.map((lane) => ({
        ...lane,
        children: (Array.isArray(lane.children) ? lane.children : []).map((child) =>
          typeof child === 'object' && child !== null && child.type === 'node' && !survivors.has(child) ? brokenNode(child) : child,
        ),
      }))
      node = {
        ...node,
        children: kids.map((child) => {
          if (child.type === 'lane') return rewrittenLanes[lanes.indexOf(child)] ?? child
          if (child.type === 'node') return survivors.has(child) ? child : brokenNode(child)
          if (child.type === 'edge') return ids.has(child.props?.from ?? '') && ids.has(child.props?.to ?? '') ? child : brokenEdge(child)
          return child
        }),
      }
    }
    if (node.type === 'table' && props.filter !== undefined && readBinding(props.filter).scope !== 'state') {
      return failNode(node, path, 'table.filter 只能绑定 $state.*')
    }
    let conditionExpression = null
    const inRepeatTemplate = parentType === 'repeat'
    if (props.when !== undefined && typeof props.when !== 'boolean'
      && readBinding(props.when).scope !== 'state' && !(inRepeatTemplate && readBinding(props.when).scope === 'data')) {
      if (typeof props.when === 'string' && (props.when.includes('$state.') || inRepeatTemplate && props.when.includes('$data.'))) conditionExpression = compileDataset(props.when)
      if (conditionExpression === null) return failNode(node, path, 'when 需要布尔值、$state.* 绑定或局部条件')
    }
    let datasetExpression = null
    if (node.type === 'repeat') {
      const items = readBinding(props.items)
      if (items.scope === undefined) {
        if (Array.isArray(items.literal)) {
          if (!fitsStateBudget(items.literal)) return failNode(node, path, 'repeat.items 数组超出安全预算')
        } else {
          datasetExpression = compileDataset(items.literal)
          if (datasetExpression === null) return failNode(node, path, 'repeat.items 需要 JSON 数组、完整绑定或纯表达式')
        }
      }
      const template = Array.isArray(node.children) ? node.children : []
      if (template.length === 0 || template.some((child) => !DRAWING_SHAPES.has(child?.type))) {
        return failNode(node, path, 'repeat 需要至少一个图形原语模板，且不允许其他子项')
      }
    }
    if (node.type === 'chart') {
      if (!['bar', 'line', 'donut', 'interval'].includes(props.kind ?? 'bar')) return failNode(node, path, 'chart.kind 只能为 bar/line/donut/interval')
      const isInterval = props.kind === 'interval'
      if (isInterval) {
        if (props.label !== undefined) {
          props = { ...props, title: props.title ?? props.label }
          delete props.label
        }
        if (props.title !== undefined && (typeof props.title !== 'string' || props.title.trim() === '' || props.title.length > 120)) {
          return failNode(node, path, 'chart.label 需要 120 字以内的非空标题')
        }
        if (props.xScale !== undefined || props.yUnit !== undefined) {
          return failNode(node, path, 'chart.interval 不支持 xScale/yUnit')
        }
        const domainBinding = readBinding(props.domain)
        if (props.domain !== undefined && domainBinding.scope === undefined
          && (!Array.isArray(props.domain) || props.domain.length !== 2
            || !Number.isFinite(props.domain[0]) || !Number.isFinite(props.domain[1]) || props.domain[0] >= props.domain[1]
            || !Number.isFinite(props.domain[1] - props.domain[0]))) {
          return failNode(node, path, 'chart.interval.domain 需要 [min,max] 有限数值范围或完整绑定')
        }
      } else if (props.title !== undefined || props.label !== undefined) {
        props = { ...props }
        delete props.title
        delete props.label
      }
      if (props.xScale !== undefined && (props.kind !== 'line' || props.xScale !== 'linear')) return failNode(node, path, '数值横轴只用于折线图')
      if (props.yUnit !== undefined && typeof props.yUnit !== 'string') return failNode(node, path, 'chart.yUnit 需要文本或状态绑定')
      if (binding?.scope === 'state' && props.cursor === props.bind) {
        // A redundant read of the same path adds no second source of time.
        props = { ...props }
        delete props.cursor
      }
      if (props.scrub !== undefined) {
        if ((!isInterval && props.kind !== 'line') || props.cursor !== undefined) {
          return failNode(node, path, 'chart.scrub 只用于折线图和区间图，且不能与 chart.cursor 同时使用')
        }
        const label = typeof props.scrub === 'string' ? props.scrub.trim() : ''
        if (label === '' || props.scrub.length > 120 || readBinding(label).scope !== undefined) {
          return failNode(node, path, 'chart.scrub 需要 120 字以内的非空字面标签')
        }
        props = { ...props, scrub: label }
        if (!isInterval) props.xScale = 'linear'
      }
      if (props.play !== undefined && (typeof props.play !== 'number' || !Number.isFinite(props.play)
        || props.play < 0.5 || props.play > 60 || props.scrub === undefined)) {
        return failNode(node, path, 'chart.play 需要 0.5–60 秒，且要求启用 chart.scrub')
      }
      if (binding !== null) {
        if (!isInterval && props.scrub === undefined) return failNode(node, path, 'chart.bind 需要 chart.scrub')
        if (props.cursor !== undefined) return failNode(node, path, 'chart.bind 不能与 chart.cursor 同时使用')
        const current = resolveValue(props.bind, { state })
        if (writeStatePath(state, binding.key, Object.is(current, 0) ? 1 : 0) === state) {
          return failNode(node, path, 'chart.bind 需要可写的 $state.* 路径')
        }
      }
      if (props.cursor !== undefined && ((!isInterval && props.xScale !== 'linear')
        || (!Number.isFinite(props.cursor) && readBinding(props.cursor).scope !== 'state'))) {
        return failNode(node, path, 'chart.cursor 需要数值横轴，以及数值或 $state.* 绑定')
      }
      // A single named sequence has an ordinal axis. Never discard the tail
      // as extra fields of a pair or invent coordinates for a numeric axis.
      if (props.kind === 'line' && props.xScale === undefined && props.xUnit === undefined
        && props.marks === undefined && Array.isArray(props.series) && props.series.length === 1) {
        const row = props.series[0]
        if (Array.isArray(row) && row.length > 2 && row.length <= LIMITS.series + 1
          && typeof row[0] === 'string' && row.slice(1).every(Number.isFinite)) {
          const points = row.slice(1).map((y, i) => [i + 1, y])
          props = { ...props, series: [[row[0], points]] }
        }
      }
      const seriesBinding = readBinding(props.series)
      const namedTraces = props.kind === 'line' && seriesBinding.scope === undefined ? chartTraces(seriesBinding.literal, props.xUnit) : null
      if (namedTraces !== null && props.xScale === undefined) props = { ...props, xScale: 'linear' }
      if (props.marks !== undefined) {
        const marksBinding = readBinding(props.marks)
        if ((!isInterval && props.xScale !== 'linear') || (marksBinding.scope === undefined && chartMarks(marksBinding.literal) === null)) {
          return failNode(node, path, 'chart.marks 需要数值横轴，以及 1–6 个升序时间节点或本地数据绑定')
        }
      }
      if (isInterval && seriesBinding.scope === undefined) {
        const domain = readBinding(props.domain)
        const staticIntervals = chartIntervals(seriesBinding.literal)
        if (staticIntervals !== null) {
          if (domain.scope === undefined && props.domain !== undefined && chartIntervals(seriesBinding.literal, domain.literal) === null) {
            return failNode(node, path, 'chart.interval.domain 需要有限正跨度且与区间范围可合并')
          }
        } else {
          if (Array.isArray(seriesBinding.literal)) return failNode(node, path, 'chart.interval.series 包含无效区间')
          datasetExpression = compileDataset(seriesBinding.literal)
          if (datasetExpression === null) return failNode(node, path, 'chart.interval.series 需要 1–60 行有效区间或数组表达式')
        }
      } else if (seriesBinding.scope === undefined && chartMatrix(seriesBinding.literal, props.xScale, props.xUnit) === null
        && namedTraces === null) {
        datasetExpression = compileDataset(seriesBinding.literal)
        if (datasetExpression === null) return failNode(node, path, 'chart.series 需要点列、状态绑定或纯表达式')
      }
    }
    if (node.type === 'drawing') {
      const children = Array.isArray(node.children) ? node.children : []
      const views = children.filter((child) => child?.type === 'view')
      const declarations = children.flatMap((child) => child?.type === 'view' && Array.isArray(child.children) ? child.children : [child])
      const count = declarations.reduce((sum, child) => sum + (child?.type === 'repeat'
        ? (Array.isArray(child.children) ? child.children.length : 0)
        : 1), 0)
      if (views.length > DRAWING_MAX_VIEWS) return failNode(node, path, `drawing 最多支持 ${DRAWING_MAX_VIEWS} 个 view`)
      if (count === 0 || count > DRAWING_MAX_SHAPES) return failNode(node, path, `drawing 需要 1–${DRAWING_MAX_SHAPES} 个图形原语`)
    }
    // A drag target owns one declared point. Computed geometry and repeat templates are read-only.
    if (node.type === 'circle' && props.drag !== undefined) {
      const point = readBinding(props.at)
      const initial = resolveValue(props.at, { state })
      if (typeof props.drag !== 'string' || !props.drag.trim() || props.drag.length > 80 || inRepeatTemplate
        || point.scope !== 'state' || !drawingPoint(initial) || !viewport
        || initial[0] < 0 || initial[1] < 0 || initial[0] > viewport.width || initial[1] > viewport.height
        || writeStatePath(state, point.key, [initial[0] === 0 ? 1 : 0, initial[1]]) === state) {
        return failNode(node, path, 'circle.drag 需要名称和画布内可写的 at="$state.点" 初始坐标 [x,y]，不可放进 repeat')
      }
      bindPaths.push(point.key)
    }
    const geometryExpressions = {}
    const readoutExpressions = {}
    for (const key of READOUT_FIELDS[node.type] ?? []) {
      const expression = compileReadoutExpression(props[key])
      if (expression !== null) readoutExpressions[key] = expression
    }
    const compileGeometry = (key, source) => {
      if (!source.includes('$state.') && !(inRepeatTemplate && source.includes('$data.'))) return undefined
      const expression = compileDataset(source)
      if (expression === null) return undefined
      geometryExpressions[key] = expression
      return source
    }
    if ((node.type === 'drawing' || node.type === 'view' || shape) && drawingProps(node.type, props, null, compileGeometry) === null) {
      return failNode(node, path, `${node.type} 的图形属性无效或超出预算`)
    }
    if (node.type === 'text' && typeof props.text === 'string' && props.text.length > LIMITS.text) {
      return failNode(node, path, `text 超过 ${LIMITS.text} 字`)
    }
    if (node.type === 'table') {
      // columns/rows 可为字面量，也可绑定到 $state.*（派生状态）；绑定形态在渲染期解析后再归一。
      const positional = props.columns === undefined
      const columnsBound = readBinding(props.columns).scope !== undefined
      const rowsBinding = readBinding(props.rows)
      datasetExpression = compileDataset(rowsBinding.literal)
      const rowsBound = rowsBinding.scope !== undefined || datasetExpression !== null
      if (!positional && !columnsBound && (!Array.isArray(props.columns) || props.columns.length === 0 || props.columns.length > 12)) return failNode(node, path, 'table 需要 1–12 列')
      if (!rowsBound && !Array.isArray(props.rows)) return failNode(node, path, 'table 需要 rows 数组或 $state 绑定')
      if (!rowsBound && Array.isArray(props.rows) && props.rows.length > 200) return failNode(node, path, 'table 最多 200 行')
      if (!positional && !columnsBound) {
        const columnsOk = props.columns.every((column) => typeof column === 'string' || (isRecord(column) && typeof column.label === 'string' && (column.key === undefined || (typeof column.key === 'string' && !RESERVED.has(column.key) && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/u.test(column.key)))))
        if (!columnsOk) return failNode(node, path, 'table.columns 需要字符串或 {key,label} 描述符')
      }
      if (!rowsBound) {
        if (positional && positionalTableColumns(props.rows) === null) return failNode(node, path, '无表头的 table 需要 1–12 列位置数据')
        const rowsOk = props.rows.every((row) => Array.isArray(row) || (row !== null && typeof row === 'object'))
        if (!rowsOk) return failNode(node, path, 'table.rows 的每一项需要数组或对象')
      }
      if (columnsBound || rowsBound || props.caption !== undefined) {
        // 绑定形态没有静态体积可比，只校验绑定路径安全性（readBinding 已保证）
        const staticBytes = JSON.stringify({ columns: columnsBound ? undefined : props.columns, rows: rowsBound ? undefined : props.rows }).length
        if (staticBytes > LIMITS.stateBytes) return failNode(node, path, 'table 数据超出容量预算')
      }
      if (JSON.stringify(props).length > LIMITS.stateBytes) return failNode(node, path, 'table 数据超出容量预算')
    }
    if (node.type === 'paragraph') {
      const inlineKids = Array.isArray(node.children) ? node.children : []
      const bad = inlineKids.find((child) => child === null || typeof child !== 'object' || !INLINE_TYPES.includes(child.type))
      if (bad !== undefined) return failNode(node, path, `paragraph 只接受行内组件（${INLINE_TYPES.join('/')}）`)
    }
    if (node.type === 'badge' && props.tone !== undefined && !TONES.includes(props.tone)) {
      return failNode(node, path, `badge.tone 只能是 ${TONES.join('/')}`)
    }
    if (node.type === 'callout' && props.tone !== undefined && !TONES.includes(props.tone)) {
      return failNode(node, path, `callout.tone 只能是 ${TONES.join('/')}`)
    }
    for (const type of ['metric', 'progress']) {
      if (node.type === type && props.tone !== undefined && !TONES.includes(props.tone)) {
        return failNode(node, path, `${type}.tone 只能是 ${TONES.join('/')}`)
      }
    }
    if (node.type === 'icon' && !ICONS.includes(props.name)) {
      // 未知图标名不整节点丢弃：降级为 dot，保留语义可选性（图标只是装饰）
      props.name = 'dot'
    }
    if (node.type === 'link') {
      const href = typeof props.href === 'string' ? props.href : ''
      // 只接受 https 绝对地址或站内相对路径（以 / 开头）；javascript:/data: 等一律拒绝
      if (!/^(https:\/\/[^\s]+|\/(?!\/)[^\s]*|#[A-Za-z][A-Za-z0-9_-]*)$/u.test(href)) return failNode(node, path, 'link 只接受 https、站内路径或安全锚点')
    }
    if (node.type === 'progress') {
      // State bindings and compiled readouts are runtime values; literals retain numeric bounds.
      const bound = readBinding(props.value).scope === 'state'
      if (!bound && readoutExpressions.value === undefined
        && (typeof props.value !== 'number' || !Number.isFinite(props.value) || props.value < 0)) {
        return failNode(node, path, 'progress.value 需要非负数字、$state 绑定或纯算式')
      }
      const maxBound = readBinding(props.max).scope === 'state'
      if (props.max !== undefined && !maxBound && readoutExpressions.max === undefined
        && (typeof props.max !== 'number' || !Number.isFinite(props.max) || props.max <= 0)) {
        return failNode(node, path, 'progress.max 需要正数、$state 绑定或纯算式')
      }
    }
    if (node.type === 'grid' && props.columns !== undefined) {
      const columns = props.columns
      if (typeof columns !== 'number' || !Number.isInteger(columns) || columns < 1 || columns > 6) {
        return failNode(node, path, 'grid.columns 需要 1–6 的整数')
      }
    }
    const children = []
    const deriveStart = derives.length
    if (spec.children && Array.isArray(node.children)) {
      const childParent = node.type === 'view' && parentType === 'drawing' ? 'drawing-view' : node.type
      for (const [index, child] of node.children.entries()) {
        const childGuards = node.type === 'views' && binding !== null && child?.type === 'view'
          ? [...deriveGuards, { path: binding.key, value: child.props?.value }]
          : deriveGuards
        const walked = walk(child, depth + 1, `${path}.children[${index}]`, childParent,
          node.type === 'drawing' && binding !== null, childGuards, node.type === 'drawing' ? props : viewport)
        if (walked === null) return null
        if (node.type === 'views' && walked.type !== 'view') continue
        children.push(walked)
      }
    }
    if (node.type === 'views' && children.length === 0) return failNode(node, path, 'views 没有可用视图')
    const hasGraphic = (child) => DRAWING_SHAPES.has(child?.type)
      || child?.type === 'repeat' && child.children.some((part) => DRAWING_SHAPES.has(part.type))
      || child?.type === 'view' && child.children.some((part) => hasGraphic(part))
    if (node.type === 'drawing' && !children.some(hasGraphic)) {
      return failNode(node, path, 'drawing 需要至少一个可验证的图形原语')
    }
    // 属性白名单：只保留组件 REGISTRY 声明的 props + 通用属性，未知属性（onClick/style/…）一律剥离
    const allowed = new Set([...Object.keys(spec.props), ...UNIVERSAL_PROPS])
    const safeProps = {}
    for (const key of Object.keys(props)) {
      if (node.type === 'view' && parentType === 'drawing' && !parentBoundDrawing && key === 'value') continue
      if (allowed.has(key)) safeProps[key] = props[key]
    }
    const normalized = { id: typeof node.id === 'string' && node.id !== '' ? node.id : path, type: node.type, props: safeProps, children }
    if (typeof node.fallback === 'string' && node.fallback.trim() !== '') normalized.fallback = node.fallback.slice(0, LIMITS.text)
    if (datasetExpression !== null) normalized.datasetExpression = datasetExpression
    if (Object.keys(geometryExpressions).length > 0) normalized.geometryExpressions = geometryExpressions
    if (Object.keys(readoutExpressions).length > 0) normalized.readoutExpressions = readoutExpressions
    if (conditionExpression !== null) normalized.conditionExpression = conditionExpression
    if (node.type === 'derive') derives.push({ node: normalized, source: node, path, guards: deriveGuards })
    if (node.type === 'views' && binding !== null && derives.length > deriveStart) normalized.hasConditionalDerives = true
    if (binding !== null) bindPaths.push(binding.key)
    return normalized
  }

  const root = walk(input?.root, 1, 'root')
  if (fatal.length > 0 || root === null) return { ok: false, errors: fatal, fallback }
  const { ordered: derivePlan, rejected } = planDerives(derives, bindPaths, state)
  for (const [index, reason] of rejected) {
    const derive = derives[index]
    Object.assign(derive.node, failNode(derive.source, derive.path, reason))
  }
  // 根节点若只能降级，等于整份文档没有可信结构 → 整段拒绝（不做半残渲染）
  if (root.degraded === true) {
    return { ok: false, errors: diagnostics.length === 0 ? ['根节点不合法'] : diagnostics, fallback: fallback || root.props.text }
  }
  return {
    ok: true,
    errors: [],
    degraded,
    diagnostics,
    derivePlan,
    ast: { version: IUI_VERSION, state, root, density, fallback, title: typeof input?.title === 'string' ? input.title : '' },
  }
}

/** Recover positional rows without inventing column names or object field order. */
export function positionalTableColumns(rows) {
  if (!Array.isArray(rows) || rows.length > 200) return null
  let count = 0
  for (const row of rows) {
    if (!Array.isArray(row) || row.length > 12) return null
    count = Math.max(count, row.length)
  }
  return Array(count).fill('')
}

/** 表格归一：列可为字符串或 {key,label}，行可为二维数组或对象；输出纯二维字符串表。 */
export function tableMatrix(props) {
  const rawColumns = Array.isArray(props?.columns) ? props.columns : []
  const columns = rawColumns.map((column) => {
    if (typeof column === 'string') return { key: null, label: column }
    const key = typeof column?.key === 'string' ? column.key : null
    return { key, label: String(column?.label ?? column?.key ?? '') }
  })
  const matrix = (Array.isArray(props?.rows) ? props.rows : []).map((row) => {
    if (Array.isArray(row)) return columns.map((_, index) => row[index] ?? '')
    return columns.map((column) => {
      if (column.key !== null) return row?.[column.key] ?? ''
      return row?.[column.label] ?? ''
    })
  })
  return { columns: columns.map((column) => column.label), rows: matrix }
}

/** 局部降级：把一段文本包成合法的 text 节点（客户端/测试共用）。 */
export function degradeToText(text) {
  return { id: 'degraded', type: 'text', props: { text: String(text ?? '') }, children: [] }
}
