/**
 * IUI 围栏文档入口：直播与完成消息的解析、校验、可读降级、诊断和有界缓存。
 * 只产出纯数据，不持有所渲染组件的交互状态。
 */
import * as IUI_AST from './iui-ast.js'
import * as MIOPIIK_ML from './miopiik-ml.js'

export const IUI_FALLBACK_NOTICE = '这部分内容暂不可用。'

export const IUI_DOCUMENT_LIMITS = Object.freeze({
  cacheEntries: 24,
  cacheChars: 160_000,
  maxCacheableChars: 24_000,
  diagnostics: 8,
  diagnosticChars: 180,
})

const DENSITY_CONTROLS = new Set(['segmented', 'toggle', 'slider', 'input'])
const DENSITY_STRUCTURES = new Set(['card', 'table', 'chart', 'steps', 'diagram', 'drawing', 'views'])

/** Use the declared structure and ignore collapsed details so layout stays stable during interaction. */
export function inferDensity(root) {
  let controls = 0
  let structures = 0
  const visit = (item) => {
    if (item.type === 'details') return
    if (DENSITY_CONTROLS.has(item.type)) controls += 1
    if (DENSITY_STRUCTURES.has(item.type)) structures += 1
    for (const child of item.children) visit(child)
  }
  visit(root)
  if (controls >= 2 || structures >= 2) return 'panel'
  return structures === 1 ? 'compact' : 'inline'
}

export function isComputationOnly(item) {
  if (item.type === 'derive') return true
  return (item.type === 'column' || item.type === 'row' || item.type === 'grid')
    && item.children.length > 0 && item.children.every(isComputationOnly)
}

/** 诊断文本统一限长，避免把完整错误串带进 DOM 属性。 */
export function diagnosticText(messages) {
  const list = Array.isArray(messages) ? messages : []
  return JSON.stringify(list.slice(0, IUI_DOCUMENT_LIMITS.diagnostics)
    .map((message) => String(message).slice(0, IUI_DOCUMENT_LIMITS.diagnosticChars)))
}

/** 整块降级时的可读摘要与合并诊断（不含渲染）。 */
export function describeIuiFallback({ fallback, format, errors, degraded } = {}) {
  const diagnostics = [
    ...(Array.isArray(errors) ? errors : []),
    ...(Array.isArray(degraded) ? degraded : []),
  ]
  return {
    format: format ?? 'ml',
    diagnostics,
    degradedCount: diagnostics.length,
    diagnosticsText: diagnosticText(diagnostics),
    summary: typeof fallback === 'string' ? fallback : '',
  }
}

function normalizeSource(raw) {
  return String(raw ?? '').trim()
}

/** 解析围栏文本：保留旧 JSON AST 与 miopiik-ml 两条输入，永不缓存。 */
export function parseIuiDocument(raw, streaming = false) {
  const text = normalizeSource(raw)
  // source 始终随结果带回：整块降级时用它做只读原文披露。
  if (text === '') return { ok: false, errors: ['空内容'], format: 'ml', source: text }
  if (text.startsWith('{')) {
    let parsed = null
    try {
      parsed = JSON.parse(text)
    } catch {
      return { ok: false, errors: ['不是合法 JSON'], format: 'json', source: text }
    }
    if (parsed === null || typeof parsed !== 'object') return { ok: false, errors: ['AST 必须是对象'], format: 'json', source: text }
    return { ok: true, doc: parsed, format: 'json', degraded: [], source: text }
  }
  const parsed = MIOPIIK_ML.parseMiopiikMl(text, { streaming })
  return parsed.ok
    ? { ok: true, doc: parsed.doc, format: 'ml', degraded: parsed.degraded, source: text }
    : { ...parsed, format: 'ml', source: text }
}

/**
 * 校验并准备文档。流式阶段不生成状态键，完成态状态键只取内容，不取对象引用。
 */
export function prepareIuiDocument(sample, streaming = false) {
  const checked = IUI_AST.validateAst(sample)
  let sampleKey
  if (!streaming) {
    try {
      sampleKey = JSON.stringify(checked.ok ? { state: checked.ast.state, root: checked.ast.root } : sample)
    } catch {
      sampleKey = String(sample)
    }
  }
  const adaptive = checked.ok && checked.ast.density === 'auto'
  const density = checked.ok ? (adaptive ? inferDensity(checked.ast.root) : checked.ast.density) : 'panel'
  const computationOnly = checked.ok && isComputationOnly(checked.ast.root)
  return { checked, sampleKey, density, adaptive, computationOnly }
}

export function createIuiDocumentCache({
  cacheEntries = IUI_DOCUMENT_LIMITS.cacheEntries,
  cacheChars = IUI_DOCUMENT_LIMITS.cacheChars,
  maxCacheableChars = IUI_DOCUMENT_LIMITS.maxCacheableChars,
} = {}) {
  const store = new Map()
  let usedChars = 0

  const clear = () => {
    store.clear()
    usedChars = 0
  }

  const read = (text) => {
    const cached = store.get(text)
    if (cached !== undefined) {
      store.delete(text)
      store.set(text, cached)
      return cached
    }
    const parsed = parseIuiDocument(text, false)
    if (!parsed.ok) return parsed
    const prepared = prepareIuiDocument(parsed.doc, false)
    // source 与缓存键是同一个字符串引用，不额外复制、不撑大预算。
    const document = { ok: true, format: parsed.format, degraded: parsed.degraded, prepared, source: parsed.source }
    if (!prepared.checked.ok || text.length > maxCacheableChars
      || cacheEntries <= 0 || text.length > cacheChars) return document
    while (store.size >= cacheEntries || usedChars + text.length > cacheChars) {
      const oldest = store.keys().next().value
      if (oldest === undefined) break
      store.delete(oldest)
      usedChars -= oldest.length
    }
    store.set(text, document)
    usedChars += text.length
    return document
  }

  return {
    read,
    clear,
    stats: () => ({ entries: store.size, chars: usedChars }),
  }
}

const defaultCache = createIuiDocumentCache()

export function clearIuiDocumentCache() {
  defaultCache.clear()
}

export function iuiDocumentCacheStats() {
  return defaultCache.stats()
}

/**
 * 统一入口：complete 走有界缓存与完成态校验准备；
 * live / interrupted 使用流式解析且不缓存、不生成 prepared，避免未完成输出污染完成消息。
 */
export function readIuiDocument(raw, mode = 'complete') {
  const text = normalizeSource(raw)
  if (mode === 'complete') return defaultCache.read(text)
  return parseIuiDocument(text, true)
}
