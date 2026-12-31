import { legacyBundle } from './helpers/legacy.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Script, createContext } from 'node:vm'
import { apply as hostApply, Config, IUI_CHARTER, IUI_VISUAL_GUIDANCE } from '../legacy-index.js'
import { parseMiopiikMl } from '../shared/miopiik-ml.js'
import { validateAst } from '../shared/iui-ast.js'

const path = new URL('../', import.meta.url)
const text = (file) => readFileSync(new URL(file, path), 'utf8')

function loadStandalonePlugin({ preference = null, configForm } = {}) {
  let loaded
  let copied = ''
  const React = {
    createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
    useMemo(value) { return value() },
    useState(value) { return [typeof value === 'function' ? value() : value, () => {}] },
    useEffect() {},
    useId() { return 'fixture-svg' },
    useLayoutEffect() {},
    useRef() { return { current: null } },
    useCallback(value) { return value },
    useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot() },
  }
  // The page prefers the official primitives; the stub keeps the same contract.
  const primitives = {
    Switch({ checked, onChange, label, disabled, ...rest }) {
      return React.createElement('button', {
        ...rest, type: 'button', role: 'switch', 'aria-checked': checked, 'aria-label': label, disabled,
        onClick: () => !disabled && onChange(!checked),
      })
    },
    Button({ onClick, children, ...rest }) { return React.createElement('button', { ...rest, type: rest.type ?? 'button', onClick }, children) },
    Tag({ tone = 'outline', children }) { return React.createElement('span', { 'data-tone': tone }, children) },
    SegmentedControl({ id, value, options, onChange, label, disabled }) {
      return React.createElement('div', { role: 'tablist', 'aria-label': label, id },
        ...options.map((option) => React.createElement('button', {
          key: option.value, type: 'button', role: 'tab', 'aria-selected': String(option.value) === String(value),
          disabled: option.disabled || disabled, onClick: () => onChange(String(option.value)),
        }, option.label)))
    },
    StateDot({ state }) { return React.createElement('span', { 'data-state': state }) },
    DisclosureRow({ title, open, onToggle, children }) {
      return React.createElement('div', { role: 'button', 'aria-expanded': open, tabIndex: 0, onClick: onToggle },
        React.createElement('span', null, title), open ? children : null)
    },
    SegmentedTabs({ items, value, onChange, label }) {
      return React.createElement('div', { role: 'tablist', 'aria-label': label },
        ...items.map((item) => React.createElement('button', {
          key: item.value, id: item.id, type: 'button', role: 'tab', 'aria-selected': item.value === value,
          'aria-controls': item.panelId, tabIndex: item.value === value ? 0 : -1, onClick: () => onChange(item.value),
        }, item.label)))
    },
  }
  const storage = new Map(preference === null ? [] : [['miopiik.markdownEmbeds', preference]])
  let reloads = 0
  const sandbox = {
    console,
    localStorage: { getItem(key) { return storage.get(key) ?? null }, setItem(key, value) { storage.set(key, value) } },
    location: { reload() { reloads += 1 } },
    navigator: { clipboard: { writeText(value) { copied = value; return Promise.resolve() } } },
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
  assert.equal(Array.from(plugin.inject).join(','), 'slots', 'DSH slot API requires explicit Cordis injection')
  let dispose = null
  const slots = []
  plugin.apply({
    effect(callback) { dispose = callback() },
    ...(configForm === undefined ? {} : {
      inject(names, callback) {
        assert.equal(Array.from(names).join(','), 'configForms')
        callback({ configForms: { get(id) { assert.equal(id, 'miopiik-iui'); return configForm } } })
      },
    }),
    slots: {
      inject(name, register) {
        assert.ok(['plugins.bundle.config', 'conversation.chat.markdown.fence'].includes(name), 'unexpected slot: ' + name)
        register()
      },
      register(metadata, render) { slots.push({ metadata, render }); return () => {} },
    },
  })
  return {
    sandbox,
    registry: {
      renderBlock: plugin.renderBlock,
      renderBlockStreaming: plugin.renderBlockStreaming,
      renderBlockInterrupted: plugin.renderBlockInterrupted,
    },
    dispose,
    slots,
    storage,
    getReloads: () => reloads,
    getCopied: () => copied,
  }
}

/** Render host nodes recursively; function components receive their props. */
function render(node) {
  if (node === null || node === undefined || typeof node !== 'object') return []
  if (Array.isArray(node)) return node.flatMap(render)
  if (typeof node.type === 'function') return render(node.type({ ...node.props, children: node.children }))
  return [node, ...(node.children ?? []).flatMap(render)]
}

function slotBy(slots, name) {
  const entry = slots.find((slot) => slot.metadata.name === name)
  assert.ok(entry !== undefined, 'missing slot: ' + name)
  return entry
}

function renderPage(slots, props = { view: 'page' }) {
  return render(slotBy(slots, 'plugins.bundle.config').render(props))
}

test('独立包不依赖 MiOpIIk Agent，也不注册旧工具', () => {
  const manifest = JSON.parse(text('package.json'))
  assert.equal(manifest.name, 'miopiik-iui')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.ok(manifest.exports['./client'])
  // 单包：零依赖，清单与源码都不引用 Agent 包
  assert.equal(manifest.dependencies, undefined, 'IUI 必须零运行时依赖')
  assert.equal(text('package.json').includes('miopiik-dsh'), false)
  assert.doesNotMatch(text('legacy-index.js'), /miopiik-dsh|ink_view|ink_chart/u)
  assert.doesNotMatch(legacyBundle, /ink_view|ink_chart|miopiikBackstage/u)
  // 能力经原生 Markdown 围栏层接入，不占用 Agent 工具面
  assert.match(legacyBundle, /conversation\.chat\.markdown\.fence/u)
  assert.doesNotMatch(legacyBundle, /__miopiikMarkdownEmbeds/u)
  assert.match(text('legacy-index.js'), /systemPrompt/u)
  assert.doesNotMatch(text('legacy-index.js'), /ink_/u)
})

test('Host 输出约定独立注入，不占用工具面', () => {
  const sections = []
  hostApply({
    inject(names, callback) {
      if (names.join(',') === 'systemPrompt') callback({ systemPrompt: { section(value) { sections.push(value) } } })
      else if (names.join(',') === 'skills') callback({ skills: { register() { return () => {} } } })
      else throw new Error('unexpected inject: ' + names.join(','))
    },
  })
  assert.equal(sections.length, 2)
  assert.equal(sections[0].name, 'miopiik-iui:render-contract')
  assert.match(sections[0].text(), /html 围栏/u)
  assert.doesNotMatch(sections[0].text(), /miopiik-ml/u)
  assert.equal(sections[1].text(), '')
  assert.match(IUI_CHARTER, /由你按内容判断/u)
  assert.doesNotMatch(IUI_CHARTER, /优先普通 Markdown/u)
})

test('视觉构思默认关闭，profile 的 volatile 更新只改变额外提示段', () => {
  const write = Symbol.for('cosmokit.volatile.write')
  const config = Config()
  const other = Config()
  assert.equal(other.enhancedVisuals.get(), false)
  assert.throws(() => Config({ enhancedVisuals: 'false' }), /Expected a boolean/u)
  const schema = Config.toJSON()
  const field = schema.refs[schema.refs[schema.uid].dict.enhancedVisuals]
  assert.deepEqual(field, { type: 'boolean', meta: { default: false, volatile: true } })
  const childSchema = Config.dict.enhancedVisuals.toJSON()
  delete childSchema.refs[childSchema.uid].meta.volatile
  assert.equal(Config.dict.enhancedVisuals.meta.volatile, true, '宿主移除表单的 volatile 标记时不应改写源 schema')

  const sections = []
  hostApply({ inject(names, callback) {
    if (names.join(',') === 'systemPrompt') callback({ systemPrompt: { section(value) { sections.push(value) } } })
    else if (names.join(',') === 'skills') callback({ skills: { register() { return () => {} } } })
  } }, config)
  assert.equal(sections[1].name, 'miopiik-iui:visual-guidance')
  assert.equal(sections[1].interpolate, false)
  assert.equal(sections[1].text(), '')
  config.enhancedVisuals[write](true)
  assert.equal(sections[1].text(), IUI_VISUAL_GUIDANCE)
  assert.equal(sections[0].text(), IUI_CHARTER)
  assert.equal(other.enhancedVisuals.get(), false)
  config.enhancedVisuals[write](false)
  assert.equal(sections[1].text(), '')
})

test('客户端在没有 Mind/Ink/Operator 时可加载、注册围栏层、渲染并注销', () => {
  const { sandbox, registry, dispose, slots } = loadStandalonePlugin()
  assert.equal(typeof registry.renderBlock, 'function')
  assert.deepEqual(
    slots.filter((slot) => slot.metadata.name === 'conversation.chat.markdown.fence').map((slot) => slot.metadata.key).sort(),
    ['html', 'iui'],
  )
  const sample = '<ui title="演示" fallback="12次"><metric label="次数" value="12" unit="次"/></ui>'
  const parsed = parseMiopiikMl(sample)
  assert.equal(validateAst(parsed.doc).ok, true)
  const element = registry.renderBlock(sample)
  assert.equal(typeof element.type, 'function')
  const output = element.type(element.props)
  assert.equal(output.props['data-iui-output'], 'ok')
  assert.equal(output.props['data-iui-degraded'], '0')
  dispose()
  assert.equal(sandbox.__miopiikMarkdownEmbeds, undefined)
})

test('复用已闭合块的校验结果，开放流与超长块不进入完成态缓存', () => {
  const { registry } = loadStandalonePlugin()
  const source = '<ui><metric label="缓存标记" value="12"/></ui>'
  const first = registry.renderBlock(source)
  assert.equal(first.props.document.prepared.checked.ok, true)
  assert.equal(registry.renderBlock(`\n${source}\n`).props.document, first.props.document)
  assert.notEqual(registry.renderBlockStreaming(source).props.document, registry.renderBlockStreaming(source).props.document)
  assert.equal(registry.renderBlockStreaming(source).props.document.prepared, undefined)

  const oversized = '<ui><text>超长源</text>' + ' '.repeat(25_000) + '</ui>'
  assert.notEqual(registry.renderBlock(oversized).props.document, registry.renderBlock(oversized).props.document)
  for (let index = 0; index < 32; index += 1) registry.renderBlock(`<ui><metric label="其他块" value="${index}"/></ui>`)
  assert.notEqual(registry.renderBlock(source).props.document, first.props.document)

  const large = (value) => `<ui><metric label="大块" value="${value}"/>` + ' '.repeat(22_000) + '</ui>'
  const firstLarge = registry.renderBlock(large(0)).props.document
  for (let index = 1; index < 9; index += 1) registry.renderBlock(large(index))
  assert.notEqual(registry.renderBlock(large(0)).props.document, firstLarge)
})

test('开放流跳过文档状态键，停止后保留完整图元并给出局部提示', () => {
  const { registry, sandbox } = loadStandalonePlugin()
  new Script(`
    globalThis.sampleKeyWrites = 0;
    const originalStringify = JSON.stringify;
    JSON.stringify = function (value, ...args) {
      if (value && Object.hasOwn(value, 'state') && Object.hasOwn(value, 'root')) sampleKeyWrites += 1;
      return originalStringify(value, ...args);
    };
  `).runInContext(sandbox)

  const start = '<ui fallback="时序说明"><state name="x" value="12"/><drawing width="100" height="50" label="进展">'
  const shape = '<circle cx="$state.x" cy="20" r="3"/>'
  const unfinished = start + shape + '<line x1="还未完成'
  const live = render(registry.renderBlockStreaming(unfinished))
  assert.equal(live.find(node => node.props['data-iui-streaming'] === '1').props['data-iui-output'], 'ok')
  assert.equal(live.find(node => node.type === 'circle').props.cx, 12)
  assert.equal(live.some(node => node.props['data-iui-partial'] === '1'), false)
  assert.equal(sandbox.sampleKeyWrites, 0)

  const interrupted = render(registry.renderBlockInterrupted(unfinished))
  assert.equal(interrupted.find(node => node.type === 'circle').props.cx, 12)
  assert.equal(interrupted.some(node => node.type === 'line'), false)
  assert.equal(interrupted.some(node => node.props['data-iui-partial'] === '1'), true)
  assert.equal(sandbox.sampleKeyWrites, 1)

  const full = render(registry.renderBlockInterrupted(start + shape + '</drawing></ui>'))
  assert.equal(full.find(node => node.type === 'circle').props.cx, 12)
  assert.equal(full.some(node => node.props['data-iui-partial'] === '1'), false)
})

test('只包含计算的片段在流式阶段安静等待，完成后显示兜底', () => {
  const { registry } = loadStandalonePlugin()
  const source = '<ui fallback="恢复后逐步消化积压"><column><derive name="queue" expr="5"/></column></ui>'
  const partial = registry.renderBlockStreaming(source)
  assert.equal(partial.type(partial.props).props.hidden, true)
  const completed = registry.renderBlock(source)
  const nodes = render(completed)
  const fallback = nodes.find((node) => node.props['data-iui-output'] === 'invalid')
  assert.ok(fallback !== undefined)
  // 整块兜底：受信摘要进入 [data-iui-summary]；原文披露是独立折叠节点（默认收起）。
  const summary = nodes.find((node) => node.props?.['data-iui-summary'] === '1')
  assert.equal(summary?.children.join(''), '恢复后逐步消化积压')
  const disclosure = nodes.find((node) => node.props?.['data-iui-raw'] === '1')
  assert.ok(disclosure !== undefined, '兜底块应保留可展开的原文披露入口')
  assert.equal(disclosure.children.some((child) => child?.props?.['data-iui-raw-text'] === '1'), false)
})

test('绘图复用静态路径而保留同一个图层的动态形状与显隐', () => {
  const { registry } = loadStandalonePlugin()
  const element = registry.renderBlock(`<ui><state name="t" value="4"/>
    <drawing width="320" height="110" label="Path and current height">
      <path d="M4 4 h9 v8 Z" stroke="accent"/>
      <rect x="10" y="10" width="5" height="$state.t * 2"/>
      <circle cx="18" cy="18" r="3" when="$state.notify"/>
    </drawing></ui>`)
  const drawing = element.type(element.props).children.find((node) => node?.props?.item?.type === 'drawing')
  const draw = (t, notify) => render(drawing.type({
    ...drawing.props,
    scope: { state: { t } },
    visible: (node) => node.props.when === '$state.notify' ? notify : true,
  }))
  const before = draw(4, false)
  const after = draw(9, true)
  assert.equal(before.find((node) => node.type === 'path').props.d, after.find((node) => node.type === 'path').props.d)
  assert.equal(before.find((node) => node.type === 'rect').props.height, 8)
  assert.equal(after.find((node) => node.type === 'rect').props.height, 18)
  assert.equal(before.some((node) => node.type === 'circle'), false)
  assert.equal(after.some((node) => node.type === 'circle'), true)
})

test('自动横排将剩余空间优先分配给图形，维持换行的基准宽度', () => {
  const { registry } = loadStandalonePlugin()
  const chartRow = (kind) => `<row>
    <drawing width="320" height="150" label="回源示意"><circle cx="20" cy="20" r="8"/></drawing>
    <chart kind="${kind}" series='[["恢复前",12],["恢复后",4]]'/>
    <metric label="积压" value="12"/>
  </row>`
  for (const kind of ['line', 'bar', 'donut']) {
    const block = registry.renderBlock(`<ui density="auto">${chartRow(kind)}</ui>`)
    const row = render(block).find((node) => node.props['data-iui-container'] === 'row')
    assert.equal(row.props.style.flexWrap, 'wrap')
    assert.deepEqual(row.children.map((child) => child.props.style.flex), ['3 1 232px', '3 1 232px', '1 1 112px'])
  }
})

test('局部、整块和流式兜底保留读者文本并分离诊断', () => {
  const { registry } = loadStandalonePlugin()
  const renderText = (node) => render(node).flatMap((element) => element.children ?? [])
    .flat(Infinity).filter((child) => typeof child === 'string').join(' ')

  const invalid = registry.renderBlock('<ui fallback="读者说明"></ui>')
  assert.equal(invalid.props['data-iui-output'], 'invalid')
  assert.match(invalid.props['data-iui-diagnostics'], /没有可渲染内容/u)
  // 摘要与原文披露分离：读者文本只来自受信摘要，原文默认折叠、不进入可见文本。
  const invalidNodes = render(invalid)
  assert.equal(invalidNodes.find((node) => node.props?.['data-iui-summary'] === '1')?.children.join(''), '读者说明')
  assert.ok(invalidNodes.some((node) => node.props?.['data-iui-raw'] === '1'))
  const brokenJson = registry.renderBlock('{"root":')
  const brokenNodes = render(brokenJson)
  assert.equal(brokenNodes.find((node) => node.props?.['data-iui-summary'] === '1')?.children.join(''), '这部分内容暂不可用。')
  assert.ok(brokenNodes.some((node) => node.props?.['data-iui-raw'] === '1'))
  assert.doesNotMatch(renderText(invalid), /<ui|fallback=/u, '读者文本不得混入原始围栏源码')

  const partial = registry.renderBlock('<ui><text>解说里的 $state.x 是一个符号</text><unknown fallback="原节点说明"/><slider label="坏控件"/><text text="$state.missing"/></ui>')
  assert.match(renderText(partial), /解说里的 \$state\.x 是一个符号 原节点说明/u)
  assert.doesNotMatch(renderText(partial), /未知标签|bind=|\$state\.missing/u)
  assert.ok(!render(partial).some((node) => node.type === 'input'))
  assert.ok(render(partial).some((node) => node.props['data-iui-partial'] === '1'))

  const live = registry.renderBlockStreaming('<ui><column><metric label="已经完成" value="1"/><slider label="还没写完')
  assert.match(renderText(live), /已经完成 1/u)
  assert.doesNotMatch(renderText(live), /还没写完|没有闭合|暂不可用/u)
  assert.equal(registry.renderBlockStreaming('<ui').props.hidden, true)
})

test('插件页承载全部设置：一个开关 + 状态行，不展示预览、示例源码或设置页页签', async () => {
  const { slots, storage, getReloads } = loadStandalonePlugin()
  assert.equal(slots.filter((slot) => slot.metadata.name === 'plugins.bundle.config').length, 1, '只应注册一个插件配置页')
  assert.equal(slots.find((slot) => slot.metadata.name === 'plugins.bundle.config').metadata.key, 'miopiik-iui')
  const nodes = renderPage(slots)
  assert.ok(nodes.some((node) => node.props?.['data-iui-plugin-settings'] === '1'))
  const allSwitches = nodes.filter((node) => node.props?.role === 'switch')
  assert.equal(allSwitches.length, 1, '只应有一个真实的显示开关')
  const switches = allSwitches.filter((node) => node.props?.['aria-label'] === '在聊天中显示 IUI')
  assert.equal(switches.length, 1, '真实开关应可按 aria-label 定位')
  assert.equal(switches[0].props['aria-checked'], true)
  assert.equal(nodes.some((node) => node.props?.['data-iui-settings-preview'] !== undefined), false, '不应再展示效果预览')
  assert.equal(nodes.some((node) => node.props?.['data-iui-preview-source'] === '1'), false, '不应展示示例源码')
  assert.equal(nodes.some((node) => (node.children ?? []).flat(Infinity).includes('示例与复制')), false, '不应保留示例与复制分区')
  assert.equal(nodes.some((node) => node.type === 'button' && (node.children ?? []).flat(Infinity).includes('复制示例')), false, '不应保留复制示例按钮')
  assert.ok(nodes.some((node) => node.props?.['data-iui-fence-state'] === 'native'), '应报告原生围栏层已接入')
  const text = nodes.flatMap((node) => node.children ?? []).flat(Infinity).filter((child) => typeof child === 'string').join(' ')
  assert.match(text, /仅作用于当前浏览器/u)
  assert.match(text, /可交互的图表、表格和图形/u)
  // 开关真实生效：写偏好并请求刷新
  switches[0].props.onClick()
  assert.equal(storage.get('miopiik.markdownEmbeds'), '0')
  assert.equal(getReloads(), 1)

  // 关闭偏好下的开关行为
  const disabled = loadStandalonePlugin({ preference: '0' })
  const disabledNodes = renderPage(disabled.slots)
  const disabledSwitch = disabledNodes.find((node) => node.props?.role === 'switch' && node.props?.['aria-label'] === '在聊天中显示 IUI')
  assert.equal(disabledSwitch.props['aria-checked'], false)
  disabledSwitch.props.onClick()
  assert.equal(disabled.storage.get('miopiik.markdownEmbeds'), '1')
  assert.equal(disabled.getReloads(), 1)
})

test('原生围栏层尊重浏览器渲染开关：关闭时交还宿主代码块', () => {
  const sample = '<ui><metric label="次数" value="12"/></ui>'
  const child = { type: 'pre', props: { children: ['native-code'] } }
  const off = loadStandalonePlugin({ preference: '0' })
  const on = loadStandalonePlugin()
  for (const [lang, code] of [['iui', sample], ['html', '<mi-value expr="1 + 1"></mi-value>']]) {
    const layer = app => app.slots.find(slot => slot.metadata.name === 'conversation.chat.markdown.fence' && slot.metadata.key === lang)
    const props = { lang, code, streaming: false, children: child }
    assert.equal(layer(off).render(props), child)
    assert.notEqual(layer(on).render(props), child)
    if (lang === 'html') {
      assert.equal(layer(on).render({ ...props, streaming: true }).props.streaming, true)
      assert.equal(layer(on).render(props).props.streaming, false)
    }
  }
})

test('增强生成读取 profile 的确认状态，并通过 Host 持久化，不写浏览器偏好', async () => {
  let snapshot = { status: 'ready', value: { enhancedVisuals: false }, writable: true }
  let accepted = false
  const writes = []
  const page = loadStandalonePlugin({ configForm: {
    subscribe() { return () => {} },
    getSnapshot() { return snapshot },
    async set(key, value) {
      writes.push([key, value])
      if (accepted) snapshot = { ...snapshot, value: { enhancedVisuals: value } }
      return accepted
    },
  } })
  const toggle = () => renderPage(page.slots).find((node) => node.props?.['aria-label'] === '增强视觉构思')
  assert.equal(toggle().props['aria-checked'], false)
  await toggle().props.onClick()
  assert.equal(toggle().props['aria-checked'], false)
  accepted = true
  await toggle().props.onClick()
  assert.equal(toggle().props['aria-checked'], true)
  snapshot = { ...snapshot, writable: false }
  assert.equal(toggle().props.disabled, true)
  await toggle().props.onClick()
  assert.deepEqual(writes, [['enhancedVisuals', true], ['enhancedVisuals', true]])
  assert.equal(page.storage.size, 0)
  assert.equal(page.getReloads(), 0)
  snapshot = { status: 'unavailable' }
  assert.equal(toggle(), undefined)
})

test('鼓励程度通过 Host 配置表单读取、持久化并显示在插件页', async () => {
  let snapshot = { status: 'ready', value: { enhancedVisuals: false, encouragement: 'balanced' }, writable: true }
  const writes = []
  const page = loadStandalonePlugin({ configForm: {
    subscribe() { return () => {} },
    getSnapshot() { return snapshot },
    async set(key, value) {
      writes.push([key, value])
      snapshot = { ...snapshot, value: { ...snapshot.value, [key]: value } }
      return true
    },
  } })
  const nodes = renderPage(page.slots)
  assert.ok(
    nodes.some((node) => node.props?.['aria-label'] === 'IUI 鼓励程度'),
    '插件页应显示 IUI 鼓励程度设置',
  )
  const options = () => renderPage(page.slots)
    .filter((node) => node.props?.role === 'tab')
    .filter((node) => ['克制', '平衡', '积极'].includes(node.children?.[0]))
  assert.deepEqual(options().map((node) => node.children[0]), ['克制', '平衡', '积极'])
  assert.equal(options().find((node) => node.children[0] === '平衡').props['aria-selected'], true)
  await options().find((node) => node.children[0] === '积极').props.onClick()
  assert.deepEqual(writes, [['encouragement', 'eager']])
  snapshot = { ...snapshot, writable: false }
  assert.ok(options().every((node) => node.props.disabled === true), '只读 profile 应禁用鼓励程度选项')
  snapshot = { status: 'unavailable' }
  assert.equal(options().length, 0)
})

test('旧 profile 有 htmlFirst 字段时，插件页也只保留显示与表达偏好', () => {
  const value = { enhancedVisuals: true, htmlFirst: false, encouragement: 'balanced' }
  const page = loadStandalonePlugin({ configForm: {
    subscribe() { return () => {} },
    getSnapshot() { return { status: 'ready', value, writable: true } },
  } })
  const nodes = renderPage(page.slots)
  assert.equal(nodes.some(n => n.props?.['aria-label'] === '优先使用 HTML'), false)
  assert.equal(nodes.some(n => n.props?.['aria-label'] === '增强视觉构思'), true)
  assert.equal(page.storage.size, 0)
  assert.equal(page.getReloads(), 0)
})
