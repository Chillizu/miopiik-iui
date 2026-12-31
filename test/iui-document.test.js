import { legacyBundle } from './helpers/legacy.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Script, createContext } from 'node:vm'

import { writeStatePath } from '../shared/iui-ast.js'
import {
  IUI_DOCUMENT_LIMITS,
  clearIuiDocumentCache,
  createIuiDocumentCache,
  describeIuiFallback,
  diagnosticText,
  iuiDocumentCacheStats,
  parseIuiDocument,
  prepareIuiDocument,
  readIuiDocument,
} from '../shared/iui-document.js'

const SMALL = (value) => `<ui><metric label="标记${value}" value="${value}"/></ui>`

test('独立入口保留 JSON 与 ML，解析错误给出可读摘要与有界诊断', () => {
  clearIuiDocumentCache()
  const json = readIuiDocument('  {"fallback":"JSON 摘要","root":{"type":"text","props":{"text":"正文"}}}  ')
  assert.equal(json.ok, true)
  assert.equal(json.format, 'json')
  assert.equal(json.source.startsWith('{'), true)
  assert.equal(json.prepared.checked.ok, true)
  assert.equal(json.prepared.checked.ast.root.props.text, '正文')

  const ml = readIuiDocument('<ui fallback="ML 摘要"><text>正文</text></ui>')
  assert.equal(ml.ok, true)
  assert.equal(ml.format, 'ml')
  assert.equal(ml.prepared.checked.ast.fallback, 'ML 摘要')

  const empty = readIuiDocument('   ')
  assert.equal(empty.ok, false)
  assert.deepEqual(empty.errors, ['空内容'])
  assert.equal(empty.source, '')

  const broken = readIuiDocument('{"root":')
  assert.equal(broken.ok, false)
  assert.equal(broken.format, 'json')
  assert.match(broken.errors[0], /不是合法 JSON/u)
  const brokenView = describeIuiFallback({ ...broken, streaming: true })
  assert.equal(brokenView.summary, '')
  assert.equal(JSON.parse(brokenView.diagnosticsText)[0], '不是合法 JSON')

  const mlBroken = readIuiDocument('<ui fallback="读者说明"></ui>')
  assert.equal(mlBroken.ok, false)
  assert.equal(mlBroken.format, 'ml')
  const mlView = describeIuiFallback(mlBroken)
  assert.equal(mlView.summary, '读者说明')
  assert.match(mlView.diagnostics.join(' '), /没有可渲染内容/u)

  const messages = Array.from({ length: IUI_DOCUMENT_LIMITS.diagnostics + 4 }, (_, index) => `${index}-` + 'x'.repeat(400))
  const bounded = JSON.parse(diagnosticText(messages))
  assert.equal(bounded.length, IUI_DOCUMENT_LIMITS.diagnostics)
  assert.ok(bounded.every((message) => message.length <= IUI_DOCUMENT_LIMITS.diagnosticChars))
})

test('坏节点只降级自身，兄弟保留；整块拒绝仍可给出作者摘要', () => {
  clearIuiDocumentCache()
  const source = JSON.stringify({
    fallback: '整块摘要',
    root: {
      type: 'column',
      children: [
        { id: 'keep', type: 'metric', props: { label: '保留', value: 1 } },
        { id: 'bad', type: 'qrcode', fallback: '坏节点说明' },
        { id: 'sibling', type: 'text', props: { text: '合法兄弟' } },
      ],
    },
  })
  const document = readIuiDocument(source)
  assert.equal(document.ok, true)
  assert.equal(document.prepared.checked.ok, true)
  assert.equal(document.prepared.checked.degraded, 1)
  const children = document.prepared.checked.ast.root.children
  assert.deepEqual(children.map((child) => child.type), ['metric', 'text', 'text'])
  assert.equal(children[1].props.text, '坏节点说明')
  assert.equal(children[2].props.text, '合法兄弟')
  assert.match(document.prepared.checked.diagnostics[0], /qrcode/u)
  const view = describeIuiFallback({
    fallback: document.prepared.checked.ast.fallback,
    format: document.format,
    errors: document.prepared.checked.errors,
    degraded: document.degraded,
  })
  assert.equal(view.summary, '整块摘要')

  const mlBad = readIuiDocument('<ui fallback="ML 兜底"><metric label="保留" value="1"/><unknown fallback="未知节点说明"/><text>合法兄弟</text></ui>')
  assert.equal(mlBad.ok, true)
  assert.equal(mlBad.prepared.checked.ok, true)
  assert.ok(mlBad.degraded.some((message) => /未知标签/u.test(message)))
  const mlChildren = mlBad.prepared.checked.ast.root.children
  assert.equal(mlChildren.some((child) => child.type === 'metric'), true)
  assert.equal(mlChildren.some((child) => child.type === 'text' && child.props.text === '未知节点说明'), true)
  assert.equal(mlChildren.some((child) => child.type === 'text' && child.props.text === '合法兄弟'), true)

  clearIuiDocumentCache()
  const rootBad = readIuiDocument('{"fallback":"替代结论","root":{"type":"unknown-root"}}')
  assert.equal(rootBad.ok, true)
  assert.equal(rootBad.prepared.checked.ok, false)
  assert.match(rootBad.prepared.checked.errors[0], /未知组件类型 unknown-root/u)
  assert.equal(describeIuiFallback({
    fallback: rootBad.prepared.checked.fallback,
    format: rootBad.format,
    errors: rootBad.prepared.checked.errors,
    degraded: rootBad.degraded,
  }).summary, '替代结论')
  assert.deepEqual(iuiDocumentCacheStats(), { entries: 0, chars: 0 }, '校验失败的整块不进入缓存')
})

test('同一输入从未完到完整：流式/中断不缓存、不污染完成消息与状态', () => {
  clearIuiDocumentCache()
  const start = '<ui fallback="时序说明"><state name="x" value="12"/><drawing width="100" height="50" label="进展">'
  const shape = '<circle cx="$state.x" cy="20" r="3"/>'
  const unfinished = start + shape + '<line x1="还未完成'
  const full = start + shape + '</drawing></ui>'

  const live = readIuiDocument(unfinished, 'live')
  assert.equal(live.ok, true)
  assert.equal(live.format, 'ml')
  assert.equal(live.prepared, undefined)
  assert.deepEqual(iuiDocumentCacheStats(), { entries: 0, chars: 0 })
  const livePrepared = prepareIuiDocument(live.doc, true)
  assert.equal(livePrepared.checked.ok, true)
  assert.equal(livePrepared.sampleKey, undefined)
  assert.equal(livePrepared.checked.ast.root.type, 'drawing')
  assert.equal(livePrepared.checked.ast.root.children[0].type, 'circle')

  const liveAgain = readIuiDocument(unfinished, 'live')
  assert.notEqual(liveAgain, live)
  assert.notEqual(liveAgain.doc, live.doc)
  const interrupted = readIuiDocument(unfinished, 'interrupted')
  assert.notEqual(interrupted, live)
  assert.equal(interrupted.prepared, undefined)
  assert.deepEqual(iuiDocumentCacheStats(), { entries: 0, chars: 0 }, '未完成输出不进入完成态缓存')

  const liveFull = readIuiDocument(full, 'live')
  assert.equal(liveFull.ok, true)
  assert.equal(liveFull.prepared, undefined)
  assert.deepEqual(iuiDocumentCacheStats(), { entries: 0, chars: 0 }, '实时完整形态也不缓存')

  const complete = readIuiDocument(full, 'complete')
  assert.equal(complete.ok, true)
  assert.equal(complete.prepared.checked.ok, true)
  assert.equal(typeof complete.prepared.sampleKey, 'string')
  assert.notEqual(complete, liveFull)
  assert.notEqual(complete.prepared, undefined)
  assert.deepEqual(iuiDocumentCacheStats(), { entries: 1, chars: full.length })
  assert.equal(readIuiDocument(`\n${full}\n`).prepared, complete.prepared, '同一完成输入回放复用同一校验结果')

  // 交互写入必须产出新状态，不能改写缓存里的初始状态。
  const initial = complete.prepared.checked.ast.state
  const snapshot = JSON.stringify(initial)
  const next = writeStatePath(initial, 'x', 99)
  assert.notEqual(next, initial)
  assert.equal(next.x, 99)
  assert.equal(JSON.stringify(complete.prepared.checked.ast.state), snapshot)
  assert.equal(readIuiDocument(full).prepared.checked.ast.state.x, 12)
})

test('有界缓存：LRU、条数与字符上限、超大与无效块不缓存、可清空回放', () => {
  const sourceA = SMALL('A')
  const sourceB = SMALL('B')
  const sourceC = SMALL('C')
  const cache = createIuiDocumentCache({ cacheEntries: 2, cacheChars: 200, maxCacheableChars: 80 })

  const firstA = cache.read(sourceA)
  const firstB = cache.read(sourceB)
  assert.deepEqual(cache.stats(), { entries: 2, chars: sourceA.length + sourceB.length })
  assert.equal(cache.read(sourceA), firstA, '缓存命中返回同一文档')
  const firstC = cache.read(sourceC)
  assert.equal(cache.read(sourceA), firstA, '命中会刷新 LRU，不应被 C 淘汰')
  assert.notEqual(cache.read(sourceB), firstB, 'B 是最久未用，应被 C 淘汰')
  assert.notEqual(cache.read(sourceC), firstC, '读取被淘汰的 B 会再淘汰 C')
  assert.ok(cache.stats().entries <= 2)
  assert.ok(cache.stats().chars <= 200)

  const tight = createIuiDocumentCache({ cacheEntries: 10, cacheChars: sourceA.length + 1, maxCacheableChars: 80 })
  const tightA = tight.read(sourceA)
  assert.deepEqual(tight.stats(), { entries: 1, chars: sourceA.length })
  tight.read(sourceB)
  assert.deepEqual(tight.stats(), { entries: 1, chars: sourceB.length }, '字符预算不足时淘汰旧块并维持上限')
  assert.notEqual(tight.read(sourceA), tightA)

  const tiny = createIuiDocumentCache({ cacheEntries: 4, cacheChars: 100, maxCacheableChars: 16 })
  const oversized = tiny.read(sourceA)
  assert.equal(oversized.ok, true)
  assert.equal(oversized.prepared.checked.ok, true)
  assert.deepEqual(tiny.stats(), { entries: 0, chars: 0 }, '超过单块可缓存上限仍可校验但不入缓存')
  assert.notEqual(tiny.read(sourceA), oversized)

  const broken = tiny.read('{"root":')
  assert.equal(broken.ok, false)
  assert.deepEqual(tiny.stats(), { entries: 0, chars: 0 }, '解析失败不入缓存')

  clearIuiDocumentCache()
  const first = readIuiDocument(sourceA)
  const replay = readIuiDocument(sourceA)
  assert.equal(replay, first)
  clearIuiDocumentCache()
  assert.deepEqual(iuiDocumentCacheStats(), { entries: 0, chars: 0 })
  const afterClear = readIuiDocument(sourceA)
  assert.notEqual(afterClear, first)
  assert.equal(afterClear.prepared.checked.ok, first.prepared.checked.ok)
  assert.equal(afterClear.source, first.source)
})

function loadClient() {
  let loaded
  const React = {
    createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
    memo(component) { return component },
    useMemo(value) { return value() },
    useState(value) { return [typeof value === 'function' ? value() : value, () => {}] },
    useEffect() {},
    useLayoutEffect() {},
    useId() { return 'fixture-id' },
    useRef(value) { return { current: value } },
    useCallback(value) { return value },
    useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot() },
  }
  const primitives = {
    Button({ onClick, children, ...rest }) { return React.createElement('button', { ...rest, type: rest.type ?? 'button', onClick }, children) },
    Switch({ checked, onChange, label, disabled, ...rest }) {
      return React.createElement('button', { ...rest, type: 'button', role: 'switch', 'aria-checked': checked, 'aria-label': label, disabled, onClick: () => !disabled && onChange(!checked) })
    },
    Tag({ children }) { return React.createElement('span', null, children) },
    SegmentedControl({ label, options = [], value, onChange, id }) {
      return React.createElement('div', { id, role: 'tablist', 'aria-label': label },
        ...options.map((option) => React.createElement('button', { type: 'button', role: 'tab', 'aria-selected': String(option.value) === String(value), onClick: () => onChange(String(option.value)) }, option.label)))
    },
    SegmentedTabs({ items = [], value, onChange, label }) {
      return React.createElement('div', { role: 'tablist', 'aria-label': label },
        ...items.map((item) => React.createElement('button', { type: 'button', role: 'tab', 'aria-selected': item.value === value, onClick: () => onChange(item.value) }, item.label)))
    },
    StateDot({ state }) { return React.createElement('span', { 'data-state': state }) },
    DisclosureRow({ title, open, onToggle, children }) {
      return React.createElement('div', { role: 'button', 'aria-expanded': open, onClick: onToggle }, React.createElement('span', null, title), open ? children : null)
    },
  }
  const sandbox = {
    console,
    localStorage: { getItem() { return null }, setItem() {} },
    location: { reload() {} },
    navigator: { clipboard: { writeText() { return Promise.resolve() } } },
  }
  sandbox.window = sandbox
  sandbox.__ModuleLoader__ = { load(value) { loaded = value } }
  createContext(sandbox)
  new Script(legacyBundle, { filename: 'client.js' }).runInContext(sandbox, { timeout: 3000 })
  assert.equal(loaded.id, 'miopiik-iui')
  const plugin = loaded.factory((name) => {
    if (name === 'react') return React
    if (name === '@deepseek-ai/dsh-client-ui-primitives/client') return primitives
    throw new Error('unexpected dependency: ' + name)
  })
  const slots = []
  plugin.apply({
    effect() {},
    slots: {
      inject(name, callback) {
        assert.ok(['plugins.bundle.config', 'conversation.chat.markdown.fence'].includes(name), 'unexpected slot: ' + name)
        if (name === 'conversation.chat.markdown.fence') callback()
      },
      register(metadata, render) { slots.push({ metadata, render }); return () => {} },
    },
  })
  return { plugin, slots }
}

test('原生 renderBlock 与 Markdown 围栏共用入口，回放稳定且流式不串扰完成块', () => {
  const { plugin, slots } = loadClient()
  const fence = slots.find((slot) => slot.metadata.name === 'conversation.chat.markdown.fence' && slot.metadata.key === 'iui')
  assert.ok(fence !== undefined, '缺少 iui 原生围栏层')
  const source = '<ui title="回放"><metric label="计数" value="12"/></ui>'

  const native = plugin.renderBlock(source)
  const markdown = fence.render({ lang: 'iui', code: source, streaming: false, children: null })
  assert.equal(native.type, markdown.type)
  assert.equal(native.props.document, markdown.props.document, '两条路径应共享同一份完成文档')
  assert.equal(native.props.streaming, false)
  const opened = native.type(native.props)
  assert.equal(opened.props['data-iui-output'], 'ok')
  assert.equal(opened.props['data-iui-streaming'], undefined)

  const replay = plugin.renderBlock(`\n${source}\n`)
  assert.equal(replay.props.document, native.props.document, '回放同一完成块复用缓存')

  const live = plugin.renderBlockStreaming(source)
  const markdownLive = fence.render({ lang: 'iui', code: source, streaming: true, children: null })
  assert.equal(live.props.streaming, true)
  assert.equal(markdownLive.props.streaming, true)
  assert.equal(live.props.document.prepared, undefined)
  assert.equal(markdownLive.props.document.prepared, undefined)
  assert.notEqual(live.props.document, native.props.document)
  assert.notEqual(markdownLive.props.document, live.props.document)
  const liveOpened = live.type(live.props)
  assert.equal(liveOpened.props['data-iui-output'], 'ok')
  assert.equal(liveOpened.props['data-iui-streaming'], '1')
  assert.equal(plugin.renderBlock(source).props.document, native.props.document, '实时输出不得替换或污染完成缓存')

  const unfinished = '<ui fallback="未完成"><column><metric label="保留" value="1"/>'
  const interrupted = plugin.renderBlockInterrupted(unfinished)
  const markdownInterrupted = fence.render({ lang: 'iui', code: unfinished, streaming: false, children: null })
  assert.equal(interrupted.props.streaming, false)
  assert.equal(interrupted.props.document.prepared, undefined)
  assert.notEqual(interrupted.props.document, markdownInterrupted.props.document)
  const interruptedOpened = interrupted.type(interrupted.props)
  assert.equal(interruptedOpened.props['data-iui-output'], 'ok')

  const badJson = plugin.renderBlock('{"root":')
  assert.equal(badJson.props['data-iui-output'], 'invalid')
  assert.equal(badJson.props['data-iui-format'], 'json')
  assert.equal(JSON.parse(badJson.props['data-iui-diagnostics'])[0], '不是合法 JSON')

  const badRoot = plugin.renderBlock('{"fallback":"替代结论","root":{"type":"unknown-root"}}')
  const badRootOpened = badRoot.type(badRoot.props)
  assert.equal(badRootOpened.props['data-iui-output'], 'invalid')
  const summary = badRootOpened.children.flat(Infinity).find((child) => child?.props?.['data-iui-summary'] === '1')
  assert.equal(summary?.children?.join(''), '替代结论')
})

test('本地 parse/prepare 入口可直接复用于纯节点校验', () => {
  const parsed = parseIuiDocument('<ui density="auto"><text>纯入口</text></ui>')
  assert.equal(parsed.ok, true)
  const prepared = prepareIuiDocument(parsed.doc, false)
  assert.equal(prepared.checked.ok, true)
  assert.equal(prepared.density, 'inline')
  assert.equal(prepared.computationOnly, false)
  assert.equal(typeof prepared.sampleKey, 'string')
})
