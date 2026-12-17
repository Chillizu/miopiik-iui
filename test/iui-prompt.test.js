import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Config, IUI_CHARTER, IUI_PROMPT_EXAMPLES, IUI_VISUAL_GUIDANCE, apply, iuiCharter } from '../index.js'
import { ML_TAGS } from '../shared/miopiik-ml.js'
import { parseMiopiikMl } from '../shared/miopiik-ml.js'
import { TONES, validateAst } from '../shared/iui-ast.js'
import { fencedBlocks, iuiBlocks } from './helpers/fences.js'

const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8')

/** 常驻提示的体量预算：只放规则与最低语法，不让默认请求被语法书占满。 */
const CHARTER_BUDGET = 3200
const TOTAL_BUDGET = 14000


test('常驻章程只留可操作规则与最低语法：无完整示例、体量受预算约束', () => {
  assert.ok(IUI_CHARTER.length > 0)
  assert.ok(IUI_CHARTER.length <= CHARTER_BUDGET, `常驻章程 ${IUI_CHARTER.length} 字符，超过预算 ${CHARTER_BUDGET}`)
  assert.ok(IUI_CHARTER.length + IUI_VISUAL_GUIDANCE.length <= TOTAL_BUDGET, '常驻与按需提示合计超过预算')
  assert.equal(IUI_CHARTER.includes('\u0060\u0060\u0060'), false, '常驻章程不得携带完整代码围栏')
  assert.equal(iuiBlocks(IUI_CHARTER).length, 0, '常驻章程不得携带完整示例')
  assert.doesNotMatch(IUI_CHARTER, /\n##/u, '常驻章程不写小节标题')
  // 判断权留给模型，不把"优先普通 Markdown"写成硬性默认。
  assert.match(IUI_CHARTER, /由你按内容判断/u)
  assert.doesNotMatch(IUI_CHARTER, /优先普通 Markdown/u)
  assert.match(IUI_CHARTER, /不要为了画界面去查源码/u)
  assert.match(IUI_CHARTER, /用户明确只要纯文字时遵从/u)
  assert.match(IUI_CHARTER, /一句话或短段足以答完/u)
  assert.match(IUI_CHARTER, /fallback 必填/u)
})

test('常驻章程写明 iui 围栏的真实写法，避免模型写成 <iui> 标签', () => {
  assert.match(IUI_CHARTER, /Markdown 代码围栏/u)
  assert.match(IUI_CHARTER, /三个反引号加 iui 开头/u)
  assert.match(IUI_CHARTER, /不要用尖括号标签代替围栏/u)
})

test('常驻提示鼓励主动呈现有用的关系，并要求核对事实和交互边界', () => {
  assert.match(IUI_CHARTER, /无需用户点名 IUI/u)
  assert.match(IUI_CHARTER, /两个以上方案的权衡/u)
  assert.match(IUI_CHARTER, /条件分支/u)
  assert.match(IUI_CHARTER, /保持文字/u)
  assert.match(IUI_CHARTER, /不复述组件里的内容/u)
  assert.doesNotMatch(IUI_CHARTER, /一句话能说清/u)
  assert.match(IUI_CHARTER, /默认值.*对照值.*边界值/u)
  assert.match(IUI_CHARTER, /正文、图、读数和文字回退用同一组结果/u)
  assert.match(IUI_CHARTER, /两个短 view/u)
  assert.match(IUI_CHARTER, /新版：待确认/u)
})

test('绘图约束保留：只用主题色、字号 8–64、对齐 start/middle/end', () => {
  for (const token of [...TONES, 'text', 'muted', 'border', 'surface', 'none']) {
    assert.ok(IUI_CHARTER.includes(token), `章程应列出主题色 ${token}`)
  }
  assert.match(IUI_CHARTER, /8[–-]64/u)
  assert.match(IUI_CHARTER, /start\/middle\/end/u)
  assert.match(IUI_CHARTER, /不写十六进制颜色或 CSS 颜色/u)
  assert.match(IUI_CHARTER, /stroke-width/u)
  assert.match(IUI_CHARTER, /when="\$state\.mode" is="short"/u, '最低语法应保留条件显隐写法')
  // 模型输出里不允许出现十六进制色值或内联样式。
  assert.doesNotMatch(IUI_CHARTER, /#[0-9a-f]{3,8}\b/iu)
  assert.doesNotMatch(IUI_CHARTER, /style=/iu)
})

test('提示词鼓励多种形式与自由拼装，而不是只把内容压成表格', () => {
  assert.match(IUI_CHARTER, /不限块数/u)
  assert.match(IUI_CHARTER, /不同形式/u)
  assert.match(IUI_CHARTER, /不要把所有内容都压成表格/u)
  assert.match(IUI_CHARTER, /自己拼/u)
  assert.match(IUI_CHARTER, /不要为了形式多样而重复信息/u)
  assert.match(IUI_VISUAL_GUIDANCE, /选择时不要机械映射/u)
  assert.match(IUI_VISUAL_GUIDANCE, /同一数据可以有多个视角/u)
  assert.match(IUI_VISUAL_GUIDANCE, /drawing 是固定坐标画布/u)
  assert.match(IUI_VISUAL_GUIDANCE, /没有 group、rotate 属性、文字自动换行或箭头头部/u)
  assert.match(IUI_VISUAL_GUIDANCE, /不要用大段空白列伪造响应式左右对齐/u)
})

test('章程只引用真实支持的组件、图表种类与能力，不承诺未实现的东西', () => {
  const tags = [...IUI_CHARTER.matchAll(/<([a-z][a-z0-9-]*)/gu)].map((match) => match[1])
  assert.ok(tags.length >= 5, '章程应给出最低限度可解析的元素名')
  for (const tag of tags) assert.ok(Object.hasOwn(ML_TAGS, tag), `章程引用了未注册的元素 <${tag}>`)
  const kinds = /kind 取 ([\w/]+)/u.exec(IUI_CHARTER)
  assert.ok(kinds !== null, '章程应写明图表种类')
  for (const kind of kinds[1].split('/')) {
    assert.ok(['bar', 'line', 'donut', 'interval'].includes(kind), `章程承诺了未实现的图表种类 ${kind}`)
  }
  for (const surface of ['metric', 'table', 'chart', 'steps', 'views', 'diagram', 'drawing']) {
    assert.ok(IUI_CHARTER.includes(surface), `章程缺少真实支持的 ${surface}`)
  }
  // 真实能力边界：没有表单提交、网络、脚本、样式、实时数据拉取这些承诺。
  for (const forbidden of ['qrcode', '二维码', '表单', 'iframe', '<script', 'fetch(', 'WebSocket', 'websocket', '实时刷新', '自动刷新', '拉取数据']) {
    assert.equal(IUI_CHARTER.includes(forbidden), false, `章程不应承诺 ${forbidden}`)
  }
  assert.match(IUI_CHARTER, /禁止自定义脚本、样式、网络和工具调用/u)
  // 白名单里真实存在的能力不要被误判成幽灵组件。
  for (const component of ['callout', 'empty']) assert.ok(ML_TAGS[component] !== undefined, `白名单应包含 ${component}`)
  assert.match(IUI_CHARTER, /callout/u)
  assert.match(IUI_CHARTER, /empty/u)
  assert.match(IUI_CHARTER, /&&/u)
  assert.match(IUI_CHARTER, /\|\|/u)
})

test('增强视觉默认关闭；开启后才注入完整语法与示例，关闭时提示段为空', () => {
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
  assert.equal(skills[0].content, IUI_VISUAL_GUIDANCE)
  assert.equal(sections.length, 2)
  assert.equal(sections[0].text(), IUI_CHARTER)
  assert.equal(sections[1].text(), '')

  const enabledSections = []
  apply({ inject(names, callback) {
    if (names.join(',') === 'systemPrompt') callback({ systemPrompt: { section(section) { enabledSections.push(section) } } })
    else if (names.join(',') === 'skills') callback({ skills: { register() { return () => {} } } })
  } }, Config({ enhancedVisuals: true }))
  assert.equal(enabledSections[1].text(), IUI_VISUAL_GUIDANCE)
  assert.ok(IUI_VISUAL_GUIDANCE.length > IUI_CHARTER.length, '按需层应比常驻层更详细')
  const blocks = iuiBlocks(IUI_VISUAL_GUIDANCE)
  assert.equal(blocks.length, IUI_PROMPT_EXAMPLES.length, '按需层应带上全部完整示例')
  // 完整属性细节只在按需层，默认上下文不展开。
  for (const detail of ['repeat items=', 'kind="interval"', 'polar(', 'rotate(', 'accumulate(', 'marks', 'cursor', 'scrub']) {
    assert.ok(IUI_VISUAL_GUIDANCE.includes(detail), `按需层缺少完整语法细节 ${detail}`)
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
  assert.match(iuiCharter('eager'), /积极寻找适合 IUI 的表达机会/u)
  assert.match(iuiCharter('eager'), /不要为了提高出块率、组件数量或形式多样性而添加没有信息增益的界面/u)
  assert.equal(iuiCharter('unknown'), IUI_CHARTER, '未知档位退回默认章程')

  const sections = []
  const config = Config({ encouragement: 'restrained' })
  apply({ inject(names, callback) {
    if (names.join(',') === 'systemPrompt') callback({ systemPrompt: { section(section) { sections.push(section) } } })
    else if (names.join(',') === 'skills') callback({ skills: { register() { return () => {} } } })
  } }, config)
  assert.equal(sections[0].text(), iuiCharter('restrained'))
  config.encouragement[write]('eager')
  assert.match(sections[0].text(), /积极寻找适合 IUI 的表达机会/u)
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
  // 示例模块单独可导入，便于按需注入与测试。
  assert.match(source, /from '\.\/examples\.js'/u)
  assert.match(readFileSync(new URL('../examples.js', import.meta.url), 'utf8'), /export const IUI_PROMPT_EXAMPLES/u)
})

test('界面属于最终回答的正文，不要求模型输出思考过程或格式说明', () => {
  assert.match(IUI_CHARTER, /Markdown 文字和嵌入图形共用一条阅读流/u)
  assert.match(IUI_CHARTER, /无需介绍格式/u)
  // 思考折叠由宿主负责；章程不应要求模型自己写思考块或格式说明。
  for (const forbidden of ['<think', '<thinking', '思考过程', '思维链', 'reasoning', '输出说明']) {
    assert.equal(IUI_CHARTER.includes(forbidden), false, `章程不应要求模型输出 ${forbidden}`)
  }
})
