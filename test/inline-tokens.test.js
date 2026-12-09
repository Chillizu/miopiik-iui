import test from 'node:test'
import assert from 'node:assert/strict'
import { ICONS, TONES } from '../shared/iui-ast.js'
import {
  INLINE_BADGE_STYLE,
  INLINE_BADGE_TONES,
  INLINE_CODE_STYLE,
  INLINE_ICON_GLYPHS,
  INLINE_ICON_NAMES,
  INLINE_ICON_STYLE,
  INLINE_TOKEN,
  describeInlineNode,
  describeInlineToken,
  inlineBadgePaint,
  readInlineToken,
  scanInlineTokens,
} from '../shared/inline-tokens.js'
import { splitTrustedMarkdown } from '../shared/markdown-segments.js'

/** README 里的既有混排样例，不改写。 */
const SAMPLE = '构建 {{badge:success:通过}}，耗时 {{badge:neutral:42s}}；状态 {{icon:check}}。\n本地验证命令：{{code:npm test}}'

const inlineNodes = (markdown) => splitTrustedMarkdown(markdown).filter((part) => part.kind === 'inline').map((part) => part.node)

test('词法入口：位置、顺序与惰性边界', () => {
  assert.deepEqual(scanInlineTokens(SAMPLE).map((match) => match.kind), ['badge', 'badge', 'icon', 'code'])
  assert.deepEqual(scanInlineTokens(SAMPLE).map((match) => match.payload), ['success:通过', 'neutral:42s', 'check', 'npm test'])

  assert.deepEqual(scanInlineTokens('x {{icon:check}} y'), [{ kind: 'icon', payload: 'check', token: '{{icon:check}}', start: 2, end: 16 }])

  // 未知 kind、空 payload、超长、跨行都保持字面文本（不报错、不换组件）。
  for (const literal of ['{{unknown:x}}', '{{badge:}}', `{{badge:success:${'长'.repeat(121)}}}`, '{{icon:check\n}}']) {
    assert.deepEqual(scanInlineTokens(literal), [])
    assert.deepEqual(splitTrustedMarkdown(literal), [{ kind: 'text', text: literal }])
  }
  // 旧导出仍是同一份正则来源。
  assert.equal(INLINE_TOKEN.source, /\{\{(badge|icon|code):([^{}\n]{1,120}?)\}\}/u.source)
})

test('历史 token 语义：四种 tone、无 tone、未知 tone 与未知图标都保持旧行为', () => {
  assert.deepEqual(readInlineToken('badge', 'success:完成'), { type: 'badge', props: { tone: 'success', text: '完成' } })
  assert.deepEqual(readInlineToken('badge', '草稿'), { type: 'badge', props: { tone: 'neutral', text: '草稿' } })
  // 历史 token 语法只认四种 tone；info/accent 是 AST 语义色，不能从 token 进入。
  assert.deepEqual(readInlineToken('badge', 'info:待定'), { type: 'badge', props: { tone: 'neutral', text: 'info:待定' } })
  assert.deepEqual(readInlineToken('badge', 'accent:重点'), { type: 'badge', props: { tone: 'neutral', text: 'accent:重点' } })
  // code 原样保留（历史上的等宽文本不 trim）；icon 的 label 与 name 相同。
  assert.deepEqual(readInlineToken('code', '  npm test  '), { type: 'code', props: { text: '  npm test  ' } })
  assert.deepEqual(readInlineToken('icon', ' check '), { type: 'icon', props: { name: 'check', label: 'check' } })
  assert.equal(readInlineToken('unknown', 'x'), null)

  // 复用 AST 的清单：图标名/字形与 TONES 同源，tone 白名单是 TONES 的历史子集。
  assert.deepEqual(INLINE_ICON_NAMES, ICONS)
  assert.deepEqual(Object.keys(INLINE_ICON_GLYPHS).sort(), [...ICONS].sort())
  for (const tone of INLINE_BADGE_TONES) assert.ok(TONES.includes(tone), `${tone} 必须来自 AST TONES`)
  assert.deepEqual(INLINE_BADGE_TONES, ['neutral', 'success', 'warning', 'danger'])
})

test('AST 路径与 token 解析使用同一入口', () => {
  const nodes = inlineNodes(SAMPLE)
  assert.deepEqual(nodes, [
    { type: 'badge', props: { tone: 'success', text: '通过' } },
    { type: 'badge', props: { tone: 'neutral', text: '42s' } },
    { type: 'icon', props: { name: 'check', label: 'check' } },
    { type: 'code', props: { text: 'npm test' } },
  ])
  for (const match of scanInlineTokens(SAMPLE)) {
    assert.deepEqual(readInlineToken(match.kind, match.payload), nodes.shift())
  }
  // 行内代码保护仍由切分器负责，token 不在代码里被识别。
  assert.deepEqual(splitTrustedMarkdown('写法 `{{badge:success:行内代码}}`。'), [{ kind: 'text', text: '写法 `{{badge:success:行内代码}}`。' }])
})

test('渲染描述：DOM 与 JSX 共用的文字/aria/样式映射', () => {
  assert.deepEqual(describeInlineToken('badge', 'warning:待确认'), {
    kind: 'badge',
    text: '待确认',
    tone: 'warning',
    attrs: { 'data-iui-badge': 'warning' },
    style: INLINE_BADGE_STYLE,
  })
  assert.deepEqual(describeInlineToken('icon', 'shield'), {
    kind: 'icon',
    text: '⛨',
    tone: null,
    attrs: { 'data-iui-icon': 'shield', role: 'img', 'aria-label': 'shield' },
    style: INLINE_ICON_STYLE,
  })
  assert.deepEqual(describeInlineToken('icon', 'nope'), {
    kind: 'icon',
    text: '•',
    tone: null,
    attrs: { 'data-iui-icon': 'nope', role: 'img', 'aria-label': 'nope' },
    style: INLINE_ICON_STYLE,
  })
  assert.deepEqual(describeInlineToken('code', 'npm test'), {
    kind: 'code',
    text: 'npm test',
    tone: null,
    attrs: {},
    style: INLINE_CODE_STYLE,
  })
  assert.equal(describeInlineToken('unknown', 'x'), null)
  assert.equal(describeInlineToken('icon', 'constructor').text, '•')
  // AST 节点（JSX 路径）与 token（DOM 路径）描述同形；自定义 label 只在 AST 里出现。
  assert.deepEqual(describeInlineNode(readInlineToken('icon', 'clock')), describeInlineToken('icon', 'clock'))
  assert.deepEqual(describeInlineNode({ type: 'icon', props: { name: 'clock', label: '时间' } }).attrs['aria-label'], '时间')

  const palette = { neutral: ['n-bg', 'n-fg'], success: ['s-bg', 's-fg'] }
  assert.deepEqual(inlineBadgePaint('success', palette), ['s-bg', 's-fg'])
  assert.deepEqual(inlineBadgePaint('info', palette), ['n-bg', 'n-fg'])
  assert.deepEqual(inlineBadgePaint('__proto__', palette), ['n-bg', 'n-fg'])
})
