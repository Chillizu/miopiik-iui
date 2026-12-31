import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyScriptLab } from '../prompt.mjs'
import { scriptFragment } from '../tools/script-lab/replay.mjs'

test('离线实验仅接受显式、唯一、完整且有预算的 html 消息片段', () => {
  const sample = '```html\n<script>1</script>\n```'
  assert.equal(scriptFragment('正文\n' + sample), '<script>1</script>')
  assert.throws(() => scriptFragment(sample.replace('html', 'iui-js')))
  for (const bad of [sample.slice(0, -1), sample + '\n' + sample, sample.replace('html', 'js'),
    sample.replace('html', 'iui'), sample.replace('<script>1</script>', ''), sample.replace('1', '洪'.repeat(22000))]) {
    assert.throws(() => scriptFragment(bad))
  }
})

test('正式客户端仅在隔离沙箱启动脚本，发布包不含开发工具', () => {
  const sections = []
  applyScriptLab({ inject(names, callback) {
    assert.deepEqual(names, ['systemPrompt'])
    callback({ systemPrompt: { section: value => sections.push(value) } })
  } })
  assert.equal(sections.length, 1)
  for (const capability of ['dsh.context', 'dsh.copy', 'dsh.draft', '用户确认运行', '禁用网络', 'Lucide']) {
    assert.ok(sections[0].text().includes(capability), capability)
  }
  assert.match(sections[0].text(), /```html.*```/u)
  assert.doesNotMatch(sections[0].text(), /iui-js/u)
  const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8')
  assert.match(read('client.js'), /frame.sandbox = 'allow-scripts'/u)
  assert.doesNotMatch(read('client.js'), /allow-scripts allow-same-origin|allow-same-origin allow-scripts/u)
  assert.ok(!JSON.parse(read('package.json')).files.some(name => name.startsWith('tools/') && name !== 'tools/migrate-iui.mjs'))
})

test('新版鼓励简洁可用，保留动态设置，篇幅建议允许扩展且不覆盖任务要求', () => {
  let section
  let guidance = '默认指引'
  applyScriptLab({ inject(_, register) {
    register({ systemPrompt: { section(value) { section = value } } })
  } }, { principles: () => guidance })
  assert.match(section.text(), /^默认指引\n/u)
  guidance = '更新指引'
  assert.match(section.text(), /^更新指引\n/u)
  assert.match(section.text(), /每个独立片段.*最小可用.*原生控件和默认样式.*1800 字符.*(?:扩展|展开)/u)
  assert.doesNotMatch(section.text(), /不得超过|最多写|不写文件|不调用工具/iu)
})

test('试验桥只接受有限的纯文本请求，不收命令、方向控制或输入框占位符', async () => {
  const { readRequest, validSource } = await import('../tools/script-lab/bridge.js')
  assert.equal(validSource('文'.repeat(21845)), true)
  assert.equal(validSource('文'.repeat(21846)), false)
  assert.equal(validSource('  '), false)
  assert.equal(validSource({}), false)
  for (const kind of ['copy', 'draft']) {
    assert.deepEqual(readRequest({ kind, text: '甲\n乙', session: 'other' }), { kind, text: '甲\n乙' })
    for (const text of [null, 1, {}, [], ' ', 'x'.repeat(2049), '\ud800', 'a\u202eb', 'a\ue100', '\ufffc']) {
      assert.equal(readRequest({ kind, text }), null)
    }
  }
  assert.equal(readRequest({ kind: 'draft', text: '  \n/command' }), null)
  for (const kind of ['submit', 'settings', 'fetch', 'clipboard', 'tool', '__proto__']) {
    assert.equal(readRequest({ kind, text: 'x' }), null)
  }
})

test('试验插件只在显示已完成的 html 时提供面板，宿主写入限定当前会话空草稿', async () => {
  const { build } = await import('../tools/build.mjs')
  const { runInNewContext } = await import('node:vm')
  let mod, pref
  const bundle = build({ scriptLab: true })
  assert.doesNotMatch(bundle, /IUI_EXPR|IUI_AST|MIOPIIK_ML|HTML_ELEMENTS|mi-meter|mi-number|(?<!-)mi-tag|mi-calc|mi-chart|mi-diagram/)
  const sandbox = {
    TextEncoder, localStorage: { getItem: () => pref },
    window: { __ModuleLoader__: { load(value) { mod = value } } },
  }
  runInNewContext(bundle, sandbox)
  const client = mod.factory(name => name === 'react' ? { createElement: (type, props) => ({ type, props }) } : null)
  let block, binding = {}, slot, render, calls = 0
  const conversation = {
    blocks: { storeFor: () => ({ getSnapshot: () => block }) },
    input: { requestDraftInitialization(session, options) {
      assert.equal(session, binding)
      assert.equal(options.whenDraftExists, 'keep')
      assert.equal(options.prompt, 'hi')
      calls++
      return 'applied'
    } },
  }
  client.apply({
    slots: { inject: (_, fn) => fn(), register(meta, fn) {
      if (meta.name === 'conversation.chat.markdown.fence') { if (['iui', 'iui-js'].includes(meta.key)) return; assert.equal(meta.key, 'html'); slot = meta; render = fn }
    } },
    sessions: { binding: () => binding, scope: () => ({ get: () => conversation }) },
  })
  sandbox.document = { createElement: () => ({ content: { querySelectorAll: () => [
    { localName: 'script', hasAttribute: () => false, getAttribute: () => '', textContent: '1' },
  ] } }) }
  const props = { lang: 'html', streaming: false, children: 'fallback', code: '<script>1</script>', sessionId: 'first' }
  for (const patch of [{ lang: 'iui-js' }, { streaming: true }, { code: '' }, { code: '<script>' + 'a'.repeat(65537) }]) {
    assert.equal(render({ ...props, ...patch }), 'fallback')
  }
  const first = render(props).props.key
  assert.notEqual(render({ ...props, code: '<script>2</script>' }).props.key, first)
  assert.notEqual(render({ ...props, sessionId: 'second' }).props.key, first)
  pref = '0'
  assert.equal(render(props), 'fallback')
  const { offerDraft } = slot.inject('first')
  assert.equal(offerDraft('hi'), 'applied')
  block = {}
  assert.equal(offerDraft('hi'), 'blocked')
  block = undefined
  binding = {}
  assert.equal(offerDraft('hi'), 'blocked')
  assert.equal(calls, 1)
})
