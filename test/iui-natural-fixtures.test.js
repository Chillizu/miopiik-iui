import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { parseMiopiikMl } from '../shared/miopiik-ml.js'
import { validateAst } from '../shared/iui-ast.js'
import { splitTrustedBlocks } from '../shared/markdown-segments.js'

/**
 * 自然表达 fixture 的渲染前检查：解析、校验、fallback 语义与阅读流边界。
 *
 * 这些 fixture 是真实回复的固定样本，不是单元测试里的语法拼盘。
 * 真实浏览器重放在统一生成 client.js bundle 后执行；这里明确只做 AST 级检查，
 * 不把字符串断言冒充 DOM 渲染验证。
 */
const fixtureDir = new URL('./fixtures/natural/', import.meta.url)
const fixtures = readdirSync(fixtureDir).filter((name) => name.endsWith('.md')).sort()

const numbersIn = (text) => new Set((text.match(/\d+(?:\.\d+)?/gu) ?? []))
const tableRows = (markdown) => [...markdown.matchAll(/^\|(.+)\|\s*$/gmu)]
  .map((match) => match[1].split('|').map((cell) => cell.trim()))
  .filter((cells) => cells.every((cell) => /^:?-{2,}:?$/u.test(cell)) === false)

test('自然表达 fixture 目录包含固定时刻验收样本', () => {
  assert.ok(fixtures.includes('fixed-moments.md'), '缺少固定时刻验收 fixture')
})

for (const name of fixtures) {
  test(`自然表达 fixture ${name}：解析与校验零降级，fallback 可读且不夹带实现细节`, () => {
    const markdown = readFileSync(new URL(name, fixtureDir), 'utf8')
    const body = markdown.replace(/\u0060{3}iui[\s\S]*?\u0060{3}/u, '')
    const parts = splitTrustedBlocks(markdown)
    const blocks = parts.filter((part) => part.kind === 'block')
    assert.equal(blocks.length, 1, `${name} 应只有一段 iui 块`)

    const parsed = parseMiopiikMl(blocks[0].raw)
    assert.equal(parsed.ok, true, `${name} 解析失败：${parsed.errors?.join('；')}`)
    assert.deepEqual(parsed.degraded, [], `${name} 解析阶段出现降级：${parsed.degraded.join('；')}`)
    const checked = validateAst(parsed.doc)
    assert.equal(checked.ok, true, `${name} 校验失败：${checked.errors?.join('；')}`)
    assert.equal(checked.degraded, 0, `${name} AST 阶段出现 ${checked.degraded} 处降级`)

    // 阅读流：正文和界面交替出现，界面不是整个回答本身。
    assert.ok(parts.some((part) => part.kind !== 'block' && (part.raw ?? part.text ?? '').trim() !== ''), `${name} 缺少正文`)
    const blockStart = markdown.indexOf(blocks[0].raw)
    assert.ok(blockStart > 0, `${name} 的界面应嵌在正文里，而不是独占整条回答`)

    // fallback 是渲染失败时读者仍能读懂的替代文本：非空、不过长、不夹带 Markdown/语法。
    const fallback = checked.ast.fallback ?? ''
    assert.equal(typeof fallback, 'string')
    assert.ok(fallback.trim().length >= 8 && fallback.length <= 160, `${name} fallback 长度异常：${fallback.length}`)
    assert.doesNotMatch(fallback, /[\u0060*|#]/u, `${name} fallback 不应夹带 Markdown 或代码标记`)
    assert.doesNotMatch(fallback, /<\w/u, `${name} fallback 不应夹带界面语法`)

    // 非固定样例只验证确定可判断的性质：每份 fallback 都是可读的纯文字摘要，
    // 不夹带语法/属性/换行，也不是对正文的整段复制。这里不声称语义等价。
    assert.doesNotMatch(fallback, /\n/u, `${name} fallback 应是一句话`)
    assert.doesNotMatch(fallback, /\$state|\{\{|\bfallback=/u, `${name} fallback 不应夹带实现细节`)
    assert.equal(fallback.trim(), fallback, `${name} fallback 不应有首尾空白`)
    assert.ok(body.trim().length > fallback.length, `${name} fallback 不应长到顶替正文`)

    // 固定样例的结论可以逐条核对：用组件外正文验证，不把 fallback 自身当参照。
    if (name === 'fixed-moments.md') {
      assert.match(body, /15:00 发车/u)
      assert.match(body, /至少 20 分钟/u)
      assert.match(body, /恰好提前 20 分钟也算赶得上/u)
      assert.match(body, /14:35 提前 25 分钟、14:39 提前 21 分钟，都赶得上/u)
      assert.match(body, /14:40 恰好提前 20 分钟，仍赶得上/u)
      assert.match(body, /14:41 只提前 19 分钟，赶不上/u)
      assert.match(fallback, /提前至少 20 分钟/u)
      assert.match(fallback, /14:40 恰好赶上/u)
      assert.match(fallback, /14:41 赶不上/u)
      // fallback 里的数字必须能在组件外正文中找到，避免写出对不上的钟点。
      const bodyNumbers = numbersIn(body)
      for (const number of numbersIn(fallback)) {
        assert.ok(bodyNumbers.has(number), `${name} fallback 的钟点数字 ${number} 不在正文里`)
      }
    }
  })
}

test('固定时刻 fixture 用轻量控件与独立成立的文字，不把同一份数据堆三处', () => {
  const markdown = readFileSync(new URL('fixed-moments.md', fixtureDir), 'utf8')
  assert.doesNotMatch(markdown, /^\|/gmu, '正文不再用静态表重复组件里的数据')

  const block = splitTrustedBlocks(markdown).filter((part) => part.kind === 'block')[0]
  const checked = validateAst(parseMiopiikMl(block.raw).doc)
  assert.equal(checked.degraded, 0)
  const types = []
  const walk = (node) => {
    types.push(node.type)
    for (const child of node.children ?? []) walk(child)
  }
  walk(checked.ast.root)
  assert.deepEqual(types.filter((type) => ['segmented', 'metric', 'text', 'derive'].includes(type)).sort(),
    ['derive', 'derive', 'metric', 'segmented', 'text', 'text'].sort(),
    '固定时刻样本应只有一个轻量控件、一个读数、两句条件说明')
  for (const forbidden of ['table', 'chart', 'drawing', 'diagram']) {
    assert.equal(types.includes(forbidden), false, `固定时刻样本不该出现 ${forbidden}`)
  }
  // 正文独立成立：规则、等号处理和四个钟点都在文字里说清。
  for (const claim of ['15:00 发车', '至少 20 分钟', '恰好提前 20 分钟也算赶得上', '14:35', '14:39', '14:40', '14:41']) {
    assert.ok(markdown.includes(claim), `正文缺少可独立复核的说明：${claim}`)
  }
})
