import test from 'node:test'
import assert from 'node:assert/strict'
import { ICONS } from '../shared/iui-ast.js'
import {
  INLINE_BADGE_STYLE,
  INLINE_CODE_STYLE,
  INLINE_ICON_GLYPHS,
  INLINE_ICON_NAMES,
  INLINE_ICON_STYLE,
  describeInlineNode,
  inlineBadgePaint,
} from '../shared/inline-tokens.js'

test('块内徽章：保留 tone 与文字，缺少 tone 时回落 neutral', () => {
  assert.deepEqual(describeInlineNode({ type: 'badge', props: { tone: 'success', text: '通过' } }), {
    kind: 'badge',
    text: '通过',
    tone: 'success',
    attrs: { 'data-iui-badge': 'success' },
    style: INLINE_BADGE_STYLE,
  })
  assert.equal(describeInlineNode({ type: 'badge', props: { text: '草稿' } }).tone, 'neutral')
})

test('块内图标：已知名称用字形映射，未知名称回落 dot，aria 使用显式 label', () => {
  assert.equal(describeInlineNode({ type: 'icon', props: { name: 'shield' } }).text, '⛨')
  assert.equal(describeInlineNode({ type: 'icon', props: { name: 'nope' } }).text, '•')
  assert.equal(describeInlineNode({ type: 'icon', props: { name: 'clock', label: '时间' } }).attrs['aria-label'], '时间')
  assert.equal(describeInlineNode({ type: 'icon', props: { name: 'constructor' } }).text, '•')
  assert.equal(describeInlineNode({ type: 'icon', props: { name: 'check' } }).style, INLINE_ICON_STYLE)
})

test('块内代码与未知节点：代码保持原样，未知类型返回 null', () => {
  assert.deepEqual(describeInlineNode({ type: 'code', props: { text: 'npm test' } }), {
    kind: 'code',
    text: 'npm test',
    tone: null,
    attrs: {},
    style: INLINE_CODE_STYLE,
  })
  assert.equal(describeInlineNode({ type: 'text', props: { text: 'x' } }), null)
  assert.equal(describeInlineNode(null), null)
})

test('图标清单与色调映射共用 AST 来源', () => {
  assert.deepEqual(INLINE_ICON_NAMES, ICONS)
  assert.deepEqual(Object.keys(INLINE_ICON_GLYPHS).sort(), [...ICONS].sort())
  const palette = { neutral: ['n-bg', 'n-fg'], success: ['s-bg', 's-fg'] }
  assert.deepEqual(inlineBadgePaint('success', palette), ['s-bg', 's-fg'])
  assert.deepEqual(inlineBadgePaint('info', palette), ['n-bg', 'n-fg'])
  assert.deepEqual(inlineBadgePaint('__proto__', palette), ['n-bg', 'n-fg'])
})
