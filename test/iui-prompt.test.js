import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Config, IUI_CHARTER, IUI_PROMPT_EXAMPLES, IUI_STYLE_HINT, IUI_SYNTAX_REFERENCE, IUI_VISUAL_GUIDANCE, apply, iuiCharter } from '../index.js'
import { parseMiopiikMl } from '../shared/miopiik-ml.js'
import { LIMITS, REGISTRY, validateAst } from '../shared/iui-ast.js'
import { fencedBlocks, iuiBlocks } from './helpers/fences.js'

const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8')

/** 常驻提示的体量预算：只放规则与最低语法，不让默认请求被语法书占满。 */
const CHARTER_BUDGET = 1600
const TOTAL_BUDGET = 2800


test('常驻章程只留可操作规则与最低语法：无完整示例、体量受预算约束', () => {
  assert.ok(IUI_CHARTER.length > 0)
  assert.ok(IUI_CHARTER.length <= CHARTER_BUDGET, `常驻章程 ${IUI_CHARTER.length} 字符，超过预算 ${CHARTER_BUDGET}`)
  assert.ok(IUI_CHARTER.length + IUI_VISUAL_GUIDANCE.length + IUI_SYNTAX_REFERENCE.length <= TOTAL_BUDGET, '常驻与按需提示合计超过预算')
  assert.equal(IUI_CHARTER.includes('\u0060\u0060\u0060'), false, '常驻章程不得携带完整代码围栏')
  assert.equal(iuiBlocks(IUI_CHARTER).length, 0, '常驻章程不得携带完整示例')
  assert.doesNotMatch(IUI_CHARTER, /\n##/u, '常驻章程不写小节标题')
  // 判断权留给模型，不把"优先普通 Markdown"写成硬性默认。
  assert.match(IUI_CHARTER, /由你按内容判断/u)
  assert.doesNotMatch(IUI_CHARTER, /优先普通 Markdown/u)
  assert.match(IUI_CHARTER, /无需查源码/u)
  assert.match(IUI_CHARTER, /用户明确只要纯文字时遵从/u)
  assert.match(IUI_CHARTER, /禁止脚本、事件属性、联网、跳转和提交/u)
})

test('各档允许文字、行内标记和图文穿插，阅读引导不指定组件或题型', () => {
  for (const level of ['restrained', 'balanced', 'eager']) {
    const [guidance, syntax] = iuiCharter(level).split(IUI_STYLE_HINT)
    assert.match(guidance, /由你按内容判断/u)
    assert.match(guidance, /行内标记.*独立图文.*穿插/u)
    assert.match(guidance, /保持文字/u)
    assert.doesNotMatch(guidance, /mi-[a-z]|状态、进度或关键数字|闲聊、简答和代写|比较、过程、空间|一句话或短段足以答完/u)
    assert.match(syntax, /mi-tag.*mi-number.*mi-icon.*mi-meter/u)
    assert.match(syntax, /mi-slider、mi-value.*仅在 Markdown 的 html 围栏内生效/u)
    assert.match(syntax, /控件与读数放在同一 html 围栏/u)
  }
})

test('常驻章程和按需参考共同描述一种 HTML 写法，旧标签不再进入模型上下文', () => {
  assert.match(IUI_CHARTER, /Markdown 的 html 围栏/u)
  assert.match(IUI_CHARTER, /结束标签/u)
  for (const text of [IUI_CHARTER, IUI_VISUAL_GUIDANCE, IUI_SYNTAX_REFERENCE]) {
    assert.doesNotMatch(text, /miopiik-ml|iui 围栏|根元素为 ui|改用 iui|fallback 必填|bind=|mi-(row|card|column)/u)
  }
})

test('常驻提示鼓励主动呈现有用的关系，并要求核对事实和交互边界', () => {
  assert.match(IUI_CHARTER, /无需用户点名 IUI/u)
  assert.match(IUI_CHARTER, /多个方案.*权衡/u)
  assert.match(IUI_CHARTER, /条件分支/u)
  assert.match(IUI_CHARTER, /保持文字/u)
  assert.match(IUI_CHARTER, /不复述组件里的内容/u)
  assert.doesNotMatch(IUI_CHARTER, /一句话能说清/u)
  assert.match(IUI_CHARTER, /默认值.*对照值.*边界值/u)
  assert.match(IUI_CHARTER, /正文、图、读数和文字回退用同一组结果/u)
  assert.doesNotMatch(IUI_CHARTER, /依赖用 diagram|逐格核对用 table|过程用 steps/u)
  assert.match(IUI_CHARTER, /前一轮的排版没有约束力/u)
  assert.match(IUI_CHARTER, /type=reset 恢复本片初值/u)
  assert.match(IUI_CHARTER, /circle .*mi-drag/u)
})

test('原生排版和 SVG 只需要少量联动语法，不受历史 drawing 调色板限制', () => {
  for (const token of ['input', 'select', 'checkbox', 'name', 'mi-slider', 'mi-calc', 'mi-value', 'mi-if',
    '$state.', 'mi-drag', 'mi-rx', 'mi-r', 'mi-y', 'mi-height', 'mi-cx', 'mi-x2', 'viewBox']) {
    assert.ok(IUI_CHARTER.includes(token), token)
  }
  assert.doesNotMatch(IUI_CHARTER, /不写十六进制|fill\/stroke 只用|label 的 text|drawing 写/u)
  assert.match(IUI_CHARTER, /局部 CSS 与内联 SVG/u)
})

test('各档共用简短审美引导，构图由内容决定', () => {
  for (const level of ['restrained', 'balanced', 'eager']) {
    const prompt = iuiCharter(level)
    assert.equal(prompt.split(IUI_STYLE_HINT).length, 2)
    assert.match(prompt, /动手之前.*操作后/u)
    assert.match(prompt, /不限块数/u)
    assert.ok(prompt.length <= CHARTER_BUDGET)
  }
  assert.match(IUI_STYLE_HINT, /DSH.*内容本身的关系决定构图/u)
  assert.match(IUI_VISUAL_GUIDANCE, /读者.*互动/u)
  for (const hint of [IUI_STYLE_HINT, IUI_VISUAL_GUIDANCE]) {
    assert.ok(hint.length <= 150)
    assert.match(hint, /？/u)
    assert.doesNotMatch(hint, /[<>#0-9]|必须|禁止|规定|例如|示例|模板|卡片|表格|分栏|grid|button/iu)
  }
})

test('表格、图表、关系图的高级参考与实际的组件和预算相符', () => {
  for (const name of ['table', 'chart', 'diagram', 'lane', 'node', 'edge']) {
    assert.ok(Object.hasOwn(REGISTRY, name) && IUI_SYNTAX_REFERENCE.includes('mi-' + name), name)
  }
  for (const text of [IUI_CHARTER, IUI_SYNTAX_REFERENCE]) {
    assert.match(text, /kind 取 bar\/line\/donut\/interval/u)
    assert.doesNotMatch(text, /<script|WebSocket|实时刷新|自动刷新|拉取数据/u)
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
  // 示例模块单独可导入，便于离线回放与测试。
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

test('基础交互走短路径，作品可自定风格，脚本试验不进入日常提示', () => {
  for (const text of ['不调用技能', 'miopiik-iui-syntax', 'DSH 已提供', '.mi-primary', '--mi-on-accent', '作品本身可以有自己的个性', '跟随用户的字号和主题', '320px', '深浅色']) {
    assert.ok(IUI_CHARTER.includes(text), text)
  }
  assert.doesNotMatch(IUI_CHARTER + IUI_VISUAL_GUIDANCE, /iui-js|允许脚本/u)
  assert.ok(IUI_CHARTER.length < CHARTER_BUDGET)
})
