import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Config, IUI_PRINCIPLES, IUI_BASICS, IUI_CHARTER, IUI_PROMPT_EXAMPLES, IUI_STYLE_HINT, IUI_SYNTAX_REFERENCE, IUI_VISUAL_GUIDANCE, apply, iuiCharter } from '../legacy-index.js'
import { parseMiopiikMl } from '../shared/miopiik-ml.js'
import { LIMITS, REGISTRY, validateAst } from '../shared/iui-ast.js'
import { framePresetCss } from '../shared/frame-theme.js'
import { fencedBlocks, iuiBlocks } from './helpers/fences.js'

const source = readFileSync(new URL('../legacy-index.js', import.meta.url), 'utf8')

/** 常驻提示的体量预算：只放规则与最低语法，不让默认请求被语法书占满。 */
const CHARTER_BUDGET = 900
const TOTAL_BUDGET = 2800


test('常驻只组合表达原则与基本写法，各档共用一份能力说明', () => {
  assert.equal(IUI_CHARTER, IUI_PRINCIPLES + '\n' + IUI_BASICS)
  for (const level of ['restrained', 'balanced', 'eager']) {
    const prompt = iuiCharter(level)
    assert.ok(prompt.endsWith(IUI_CHARTER))
    assert.equal(prompt.split(IUI_STYLE_HINT).length, 2)
    const full = prompt + '\n' + IUI_VISUAL_GUIDANCE
    assert.ok(full.length <= CHARTER_BUDGET, `${level} 常驻及增强视觉超过预算`)
    assert.ok(full.length + IUI_SYNTAX_REFERENCE.length <= TOTAL_BUDGET, `${level} 加按需参考超过预算`)
    const guidance = prompt.slice(0, -IUI_BASICS.length) + IUI_VISUAL_GUIDANCE
    assert.doesNotMatch(guidance, /mi-[a-z]|HTML|SVG|例如|比如|举例|示例|题型|推理强度|思考模式|token|模板|卡片|表格|分栏|grid|button/iu)
  }
  assert.doesNotMatch(IUI_CHARTER, /`{3}|\n##|优先普通 Markdown/u)
  assert.equal(iuiBlocks(IUI_CHARTER).length, 0)
})

test('保留自主选择、创作意图和任务边界，鼓励读者独立判断', () => {
  assert.match(IUI_PRINCIPLES, /只影响回答的呈现.*分析、执行和验证照常进行/u)
  assert.match(IUI_PRINCIPLES, /由你按内容判断.*遵从用户的形式要求/u)
  assert.match(IUI_PRINCIPLES, /只用文字.*拼合.*自己核对/u)
  assert.match(IUI_PRINCIPLES, /重复只在.*定位或比较/u)
  assert.match(IUI_PRINCIPLES, /依据和适用条件无需操作/u)
  assert.match(IUI_PRINCIPLES, /实测、推断、示意和未知/u)
  assert.match(IUI_STYLE_HINT, /创作意图.*自绘.*混用/u)
  assert.match(IUI_VISUAL_GUIDANCE, /参照.*营造氛围/u)
  assert.match(IUI_BASICS, /仅为渲染无需查源码/u)
  assert.match(IUI_BASICS, /交互只影响当前片段，不代表用户授权/u)
  assert.match(IUI_BASICS, /围栏内禁止脚本、事件属性、联网、跳转和提交/u)
})

test('原生图文和基础交互无需参考，布局类能在预设样式里找到', () => {
  assert.match(IUI_BASICS, /html 围栏.*HTML、局部 CSS 和内联 SVG.*源码用 text 围栏/u)
  assert.match(IUI_BASICS, /同一围栏内 input、select.*name.*初值.*范围/u)
  assert.match(IUI_BASICS, /联动内容共享状态.*初值与边界/u)
  assert.match(IUI_BASICS, /结束标签/u)
  assert.match(IUI_BASICS, /仅缺扩展语法时查 miopiik-iui-syntax/u)
  for (const key of ['$state.', 'mi-calc', 'expr', 'mi-value', 'mi-if', 'mi-diagram', 'mi-chart', 'mi-table']) {
    assert.ok(IUI_BASICS.includes(key), key)
  }
  const css = framePresetCss()
  for (const token of ['.mi-grid', '.mi-stack', '.mi-wrap', '.mi-flow', '--mi-bg', '--mi-text', '--mi-muted', '--mi-border', '--mi-accent']) {
    assert.ok(IUI_BASICS.includes(token) && css.includes(token), token)
  }
})

test('细节迁往同一按需参考，旧文档语法和脚本不回流', () => {
  for (const text of [IUI_CHARTER, IUI_SYNTAX_REFERENCE, IUI_VISUAL_GUIDANCE]) {
    assert.doesNotMatch(text, /miopiik-ml|iui 围栏|根元素为 ui|fallback 必填|bind=|mi-(row|card|column)|<script|WebSocket|实时刷新|自动刷新|拉取数据|iui-js|允许脚本/u)
  }
  for (const token of ['.mi-primary', '--mi-on-accent', '--mi-min', 'checkbox', 'radio', 'mi-slider', 'type=reset',
    'viewBox', 'mi-drag', 'mi-rx', 'mi-r', 'mi-y', 'mi-height', 'mi-cx', 'mi-x2', 'mi-draw', 'mi-opacity',
    'mi-translate', 'mi-rotate', 'mi-scale', 'bar/line/donut/interval', 'x-scale', 'columns', 'rows']) {
    assert.ok(IUI_SYNTAX_REFERENCE.includes(token), token)
    assert.ok(!IUI_CHARTER.includes(token), token)
  }
  assert.match(IUI_SYNTAX_REFERENCE, /mi-node.*strong.*mi-edge/u)
  for (const name of ['table', 'chart', 'diagram', 'lane', 'node', 'edge']) {
    assert.ok(Object.hasOwn(REGISTRY, name) && IUI_SYNTAX_REFERENCE.includes('mi-' + name), name)
  }
  for (const n of [LIMITS.nodes, LIMITS.derive, LIMITS.series, LIMITS.diagramNodes]) {
    assert.ok(IUI_SYNTAX_REFERENCE.includes(String(n)))
  }
})

test('增强视觉只追加构思提示，独立的语法技能和两段提示都不携带样例', () => {
  const sections = []
  const skills = []
  const ctx = { inject(names, callback) {
    if (names.join(',') === 'systemPrompt') callback({ systemPrompt: { section(section) { sections.push(section) } } })
    else if (names.join(',') === 'skills') callback({ skills: { register(skill) { skills.push(skill); return () => {} } } })
    else throw new Error('unexpected inject: ' + names.join(','))
  } }
  apply(ctx)
  assert.equal(skills.length, 1)
  assert.equal(skills[0].name, 'miopiik-iui-syntax')
  assert.equal(skills[0].content, IUI_SYNTAX_REFERENCE)
  assert.match(skills[0].description, /controls.*SVG bindings.*charts/u)
  assert.match(skills[0].whenToUse, /missing extension syntax.*native HTML, CSS, SVG/u)
  assert.doesNotMatch(skills[0].whenToUse, /dragging/u)
  assert.doesNotMatch(skills[0].description + skills[0].whenToUse, /miopiik-ml|declarative iui/u)
  assert.equal(sections.length, 2)
  assert.equal(sections[0].text(), IUI_CHARTER)
  assert.equal(sections[1].text(), '')

  const enabledSections = []
  apply({ inject(names, callback) {
    if (names.join(',') === 'systemPrompt') callback({ systemPrompt: { section(section) { enabledSections.push(section) } } })
    else if (names.join(',') === 'skills') callback({ skills: { register() { return () => {} } } })
  } }, Config({ enhancedVisuals: true }))
  assert.equal(enabledSections[1].text(), IUI_VISUAL_GUIDANCE)
  assert.equal(enabledSections[0].text(), IUI_CHARTER)
  for (const text of [...enabledSections.map((section) => section.text()), skills[0].content]) {
    assert.equal(fencedBlocks(text).length, 0)
    assert.doesNotMatch(text, /模式：|<[a-z][a-z0-9-]*(?:\s|>)/iu)
    for (const sample of IUI_PROMPT_EXAMPLES) assert.equal(text.includes(sample.slice(0, 60)), false)
  }
  for (const detail of ['mi-table', 'mi-diagram', 'interval', 'polar', 'rotate', 'accumulate', 'marks', 'cursor', 'scrub']) {
    assert.ok(skills[0].content.includes(detail), detail)
    assert.ok(!IUI_VISUAL_GUIDANCE.includes(detail), detail)
  }
})

test('鼓励程度默认平衡，可保存并即时改变常驻章程', () => {
  const write = Symbol.for('cosmokit.volatile.write')
  assert.equal(Config().encouragement.get(), 'balanced')
  assert.throws(() => Config({ encouragement: 'always' }), /Expected restrained, balanced, or eager/u)
  const schema = Config.toJSON()
  const field = schema.refs[schema.refs[schema.uid].dict.encouragement]
  assert.deepEqual(field, { type: 'string', meta: { default: 'balanced', volatile: true } })
  assert.equal(iuiCharter('balanced'), IUI_CHARTER, '默认档不应改变现有常驻章程')
  assert.match(iuiCharter('restrained'), /克制使用 IUI/u)
  assert.doesNotMatch(iuiCharter('restrained'), /积极使用 IUI/u)
  assert.match(iuiCharter('eager'), /主动寻找.*更清楚/u)
  assert.equal(iuiCharter('unknown'), IUI_CHARTER, '未知档位退回默认章程')

  const sections = []
  const config = Config({ encouragement: 'restrained' })
  apply({ inject(names, callback) {
    if (names.join(',') === 'systemPrompt') callback({ systemPrompt: { section(section) { sections.push(section) } } })
    else if (names.join(',') === 'skills') callback({ skills: { register() { return () => {} } } })
  } }, config)
  assert.equal(sections[0].text(), iuiCharter('restrained'))
  config.encouragement[write]('eager')
  assert.equal(sections[0].text(), iuiCharter('eager'))
  config.encouragement[write]('balanced')
  assert.equal(sections[0].text(), IUI_CHARTER)
})

test('长示例独立成模块，全部可解析、零降级，且不回流到常驻章程', () => {
  assert.equal(IUI_PROMPT_EXAMPLES.length, 9)
  for (const example of IUI_PROMPT_EXAMPLES) {
    assert.match(example, /^模式：/u, '示例应以模式标注开头')
    assert.equal(fencedBlocks(example).length, 1, '每个示例只包含一个 iui 围栏')
    assert.match(example, /\u0060{3}iui\n/u, '示例必须使用 iui 围栏')
    const exampleBlock = fencedBlocks(example)[0]
    assert.ok(exampleBlock !== undefined, '示例必须包含 iui 围栏')
    const parsed = parseMiopiikMl(exampleBlock.raw)
    assert.equal(parsed.ok, true, parsed.errors?.join('；'))
    assert.deepEqual(parsed.degraded, [], '示例在解析阶段不得降级')
    const checked = validateAst(parsed.doc)
    assert.equal(checked.ok, true, checked.errors?.join('；'))
    assert.equal(checked.degraded, 0, '示例在校验阶段不得降级')
    assert.equal(IUI_CHARTER.includes(example.slice(0, 60)), false, '示例不得回流到常驻章程')
  }
  const gridExample = fencedBlocks(IUI_PROMPT_EXAMPLES[1])[0].raw
  const cards = [...gridExample.matchAll(/<card\b[^>]*>/gu)].map((match) => match[0])
  assert.ok(cards.some((card) => !card.includes('span="2"')), '卡片示例应包含真正并排的卡片，而不是全部跨列')
  // 示例模块单独可导入，便于离线回放与测试。
  assert.match(source, /from '\.\/examples\.js'/u)
  assert.match(readFileSync(new URL('../examples.js', import.meta.url), 'utf8'), /export const IUI_PROMPT_EXAMPLES/u)
})

test('界面属于最终回答的正文，不要求模型输出思考过程或格式说明', () => {
  assert.match(IUI_CHARTER, /混用文字、图形与交互/u)
  // 思考折叠由宿主负责；章程不应要求模型自己写思考块或格式说明。
  for (const forbidden of ['<think', '<thinking', '思考过程', '思维链', 'reasoning', '输出说明']) {
    assert.equal(IUI_CHARTER.includes(forbidden), false, `章程不应要求模型输出 ${forbidden}`)
  }
})

test('旧 htmlFirst 配置可读，任何值都不会恢复另一套模型写法', () => {
  assert.equal(Config.toJSON().refs[1].dict.htmlFirst, undefined)
  for (const htmlFirst of [undefined, false, true]) {
    const sections = []
    const config = Config({ htmlFirst, encouragement: 'eager', enhancedVisuals: true })
    apply({ inject(names, register) {
      if (names.includes('systemPrompt')) register({ systemPrompt: { section(s) { sections.push(s) } } })
    } }, config)
    assert.equal(sections[0].text(), iuiCharter('eager'))
    assert.equal(sections[1].text(), IUI_VISUAL_GUIDANCE)
    assert.equal(iuiCharter('balanced', htmlFirst), IUI_CHARTER)
    assert.ok(!Object.hasOwn(config, 'htmlFirst'))
  }
})
