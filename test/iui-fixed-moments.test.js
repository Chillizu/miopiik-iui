import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compileExpr, evaluateExpr } from '../shared/iui-expr.js'
import { parseMiopiikMl } from '../shared/miopiik-ml.js'
import { validateAst } from '../shared/iui-ast.js'
import { splitTrustedBlocks } from '../shared/markdown-segments.js'

/**
 * MIO-28 固定钟点与提前量验收。
 *
 * 普通问法：15:00 发车，须提前至少 20 分钟到闸口。14:35、14:39、14:40 都赶得上，
 * 14:41 赶不上；恰好 20 分钟按等号归入「赶得上」档。fixture 是回放样本，
 * 这里逐档复算初值、切换结果、文字和 fallback，并分别记录语法/渲染降级与事实偏差。
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const fixturePath = join(root, 'test', 'fixtures', 'natural', 'fixed-moments.md')
const markdown = readFileSync(fixturePath, 'utf8')
const question = '校车 15:00 发车，要求提前至少 20 分钟到闸口。14:35、14:39、14:40 和 14:41 到，分别赶得上吗？'
const block = splitTrustedBlocks(markdown).filter((part) => part.kind === 'block')[0]
const parsed = parseMiopiikMl(block.raw)
const checked = validateAst(parsed.doc)
const fallback = checked.ast.fallback
const body = markdown.replace(block.raw, '').trim()

const DEPARTURE = 15 * 60
/** 独立于 fixture 表达式的复算：提前量以分钟计，20 分钟及以上（含等号）赶得上。 */
const expected = (arriveMinutes) => {
  const lead = DEPARTURE - arriveMinutes
  return { lead, ok: lead >= 20 }
}

const evaluateRaw = (expr, scope) => {
  const result = evaluateExpr(compileExpr(expr), scope)
  assert.equal(result.ok, true, result.error)
  return result.value
}
const evaluate = (expr, arrive) => evaluateRaw(expr, { state: { arrive } })

const find = (type) => {
  let hit = null
  const walk = (node) => {
    if (hit !== null) return
    if (node.type === type) {
      hit = node
      return
    }
    for (const child of node.children ?? []) walk(child)
  }
  walk(checked.ast.root)
  return hit
}
const findAll = (type) => {
  const hits = []
  const walk = (node) => {
    if (node.type === type) hits.push(node)
    for (const child of node.children ?? []) walk(child)
  }
  walk(checked.ast.root)
  return hits
}

const SEGMENTED_VALUES = [875, 879, 880, 881]
const SEGMENTED_LABELS = ['14:35', '14:39', '14:40', '14:41']

const derives = findAll('derive')
const leadExpr = derives.find((node) => node.props.name === 'lead')?.props.expr
const okExpr = derives.find((node) => node.props.name === 'ok')?.props.expr
assert.equal(typeof leadExpr, 'string', '缺少 lead derive')
assert.equal(typeof okExpr, 'string', '缺少 ok derive')
/** 按 fixture 的 derive 顺序复算：lead 先算，ok 读 lead。 */
const compute = (arrive) => {
  const lead = evaluate(leadExpr, arrive)
  const ok = evaluateRaw(okExpr, { state: { arrive, lead } })
  return { lead, ok }
}

test('普通 DSH 问法没有界面提示；fixture 是固定样本回放', () => {
  assert.doesNotMatch(question, /iui|IUI|组件|图表|画一|界面|可视化/iu)
  assert.equal(existsSync(fixturePath), true)
  assert.match(body, /虚构规则/u, '固定时刻样本应标明虚构规则')
  assert.match(body, /回放|始终成立/u, '正文应说明哪些内容不随控件变化')
  // 回放来源：正文问题只出现在测试侧，fixture 保留模型回复原文。
  assert.equal(markdown.includes(question), false)
})

test('固定钟点与提前量：初值、四档切换、等号处理全部可复算', () => {
  // 初值：14:40，恰好提前 20 分钟，等号归入赶得上档。
  assert.equal(checked.ast.state.arrive, 880, '初值应为 14:40 对应的分钟数 880')
  const segmented = find('segmented')
  assert.equal(segmented.props.bind, '$state.arrive')
  assert.deepEqual(segmented.props.options.map((option) => option.value), SEGMENTED_VALUES)
  assert.deepEqual(segmented.props.options.map((option) => option.label), SEGMENTED_LABELS)

  const switches = []
  for (const [index, arrive] of SEGMENTED_VALUES.entries()) {
    const got = compute(arrive)
    assert.deepEqual(got, expected(arrive), `第 ${index + 1} 档 ${SEGMENTED_LABELS[index]} 复算不一致`)
    switches.push({ label: SEGMENTED_LABELS[index], arrive, ...got })
  }
  assert.deepEqual(switches.map((item) => item.lead), [25, 21, 20, 19])
  assert.deepEqual(switches.map((item) => item.ok), [true, true, true, false])

  // 等号处理写清楚：恰好 20 分钟仍是赶得上，19 分钟才赶不上。
  assert.match(body, /恰好提前 20 分钟也算赶得上/u)
  assert.match(body, /提前不足 20 分钟就赶不上/u)
  assert.equal(expected(880).ok, true)
  assert.equal(expected(881).ok, false)
  // 相同结果：14:35 与 14:39 的结果相同，且 14:40 的等号点与它们同档。
  assert.equal(expected(875).ok, expected(879).ok)
  assert.equal(expected(880).ok, expected(875).ok)
  assert.equal(expected(881).ok, false)
})

test('正文、初值读数、切换说明与文字 fallback 互相一致', () => {
  const metric = find('metric')
  assert.equal(metric.props.value, '$state.lead', '读数应绑定同一份提前量')
  assert.equal(metric.props.unit, '分钟')

  const initial = compute(checked.ast.state.arrive)
  assert.deepEqual(initial, expected(checked.ast.state.arrive))
  assert.equal(initial.lead, 20, '初值读数应为 20 分钟')
  assert.equal(initial.ok, true, '初值应显示赶得上')

  const texts = findAll('text')
  assert.equal(texts.length, 2, '应只有两句按状态切换的说明')
  const shown = texts.filter((node) => {
    const when = evaluateRaw(node.props.when, { state: compute(checked.ast.state.arrive) })
    if (!when) return false
    if (node.props.is === undefined) return true
    return String(node.props.is) === String(when)
  })
  assert.equal(shown.length, 1, '初值时恰好显示一句说明')
  assert.match(shown[0].props.text, /赶得上/u)
  assert.match(shown[0].props.text, /提前 20 分钟以上/u)
  // 到 14:41 时第二句说明生效，第一句隐藏。
  const hiddenText = texts.find((node) => node.props.is !== undefined && String(node.props.is) === 'false')
  assert.ok(hiddenText !== undefined, '应有「赶不上」分支说明')
  assert.equal(compute(881).ok, false, '14:41 应判定赶不上')
  assert.equal(evaluateRaw(hiddenText.props.when, { state: compute(881) }), false, 'when 条件在 14:41 时不成立')
  assert.equal(String(hiddenText.props.is), 'false', '第二句只在 when 为 false 时显示')

  // 正文独立成立：规则、等号与四个钟点都在文字里，不依赖控件当前值。
  for (const claim of ['15:00 发车', '至少 20 分钟', '14:35 提前 25 分钟', '14:39 提前 21 分钟', '14:40 恰好提前 20 分钟，仍赶得上', '14:41 只提前 19 分钟，赶不上']) {
    assert.ok(body.includes(claim), `正文缺少可独立复核的说明：${claim}`)
  }

  // fallback 与正文同源：等号结论和边界结论都在，数字都能在正文里找到。
  assert.match(fallback, /提前至少 20 分钟/u)
  assert.match(fallback, /14:40 恰好赶上/u)
  assert.match(fallback, /14:41 赶不上/u)
  const docNumbers = new Set(markdown.match(/\d+/gu) ?? [])
  for (const number of fallback.match(/\d+/gu) ?? []) {
    assert.ok(docNumbers.has(number), `fallback 的数字 ${number} 在正文和组件里找不到对应`)
  }

  // 用户要求：同一份数据不同时出现在正文表、组件表、读数三处。
  assert.doesNotMatch(body, /^\|/gmu, '正文不再用静态表重复组件里的数据')
  const types = []
  const walk = (node) => {
    types.push(node.type)
    for (const child of node.children ?? []) walk(child)
  }
  walk(checked.ast.root)
  for (const forbidden of ['table', 'chart', 'drawing', 'diagram']) {
    assert.equal(types.includes(forbidden), false, `固定时刻样本不该出现 ${forbidden}`)
  }
})

test('全时刻扫描：fixture 表达式与独立计算零事实偏差', () => {
  const deviations = []
  for (let arrive = 0; arrive < 24 * 60; arrive += 1) {
    const got = compute(arrive)
    const want = expected(arrive)
    if (got.lead !== want.lead || got.ok !== want.ok) deviations.push({ arrive, got, want })
  }
  assert.deepEqual(deviations, [], 'fixture 表达式与独立计算出现事实偏差')
})

test('验收记录：语法/渲染降级与事实偏差分开落盘，并标注回放级别', () => {
  const facts = {
    initial: { arrive: checked.ast.state.arrive, ...expected(checked.ast.state.arrive) },
    switches: SEGMENTED_VALUES.map((arrive, index) => ({
      label: SEGMENTED_LABELS[index],
      arrive,
      ...expected(arrive),
    })),
    equality: { depart: '15:00', leadRequired: 20, leadAt1440: 20, ok: true, leadAt1441: 19, okAt1441: false },
    sameResult: { '14:35': expected(875).ok, '14:39': expected(879).ok, '14:40': expected(880).ok },
    scanMinutes: 24 * 60,
    deviations: [],
  }
  const generationPath = join(root, '.dsh', 'tmp', 'acceptance', 'fixed-moments-generation.json')
  const generation = existsSync(generationPath) ? JSON.parse(readFileSync(generationPath, 'utf8')) : null
  const record = {
    task: 'MIO-28 固定钟点与提前量',
    fixture: 'test/fixtures/natural/fixed-moments.md',
    question,
    level: generation === null
      ? '回放样本（fixture 由本轮编写，未记录真实模型生成）'
      : '回放样本 + 隔离 profile 的一次真实生成，见 generation',
    generation,
    syntax: {
      parseOk: parsed.ok,
      parseDegraded: parsed.degraded,
      validateOk: checked.ok,
      validateErrors: checked.errors ?? [],
      astDegraded: checked.degraded,
    },
    render: {
      astLevel: checked.degraded === 0 ? 'ok' : 'degraded',
      browserDom: 'not-run：真实 DOM 回放待统一生成 client.js bundle 后执行',
    },
    facts,
    fallback: { text: fallback, equalityClaim: /恰好赶上/u.test(fallback) },
  }
  assert.equal(record.syntax.parseOk, true)
  assert.deepEqual(record.syntax.parseDegraded, [])
  assert.equal(record.syntax.validateOk, true)
  assert.equal(record.syntax.astDegraded, 0, '语法阶段不得有降级')
  assert.equal(record.render.astLevel, 'ok')
  assert.equal(record.facts.initial.lead, 20)
  assert.equal(record.facts.initial.ok, true)
  assert.deepEqual(record.facts.deviations, [])

  // 隔离 profile 的真实生成记录（本地产物；干净 clone 里不存在时跳过）。
  if (record.generation !== null) {
    assert.equal(record.generation.model.provider, 'deepseek-official')
    assert.equal(record.generation.model.model, 'deepseek-flash')
    assert.deepEqual(Object.values(record.generation.checks.moments), [true, true, true, true])
    assert.equal(record.generation.checks.equalityHandled, true)
    assert.equal(record.generation.checks.emittedFenceInThinking, false)
    assert.equal(record.generation.checks.emittedUiTagInThinking, false)
    assert.ok(record.generation.usage.inputTokens > 0)
    assert.equal(record.level.includes('真实生成'), true)
  }

  const dir = join(root, '.dsh', 'tmp', 'acceptance')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'fixed-moments.json')
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, 'utf8')
  assert.equal(existsSync(file), true)
})
