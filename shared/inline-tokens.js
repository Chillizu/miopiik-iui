/**
 * 受信行内 token 的唯一词法与映射入口。
 *
 * 同一条 `{{kind:payload}}` 文本会被三条路径消费：
 *   - AST：`splitTrustedMarkdown` 切出 `{kind:'inline', node}`，由渲染器按组件树渲染；
 *   - DOM：原生 Markdown 定稿后，`graftTrustedInline` 在文本节点里原位替换；
 *   - JSX：`iui` 块内的行内组件（paragraph/text 子节点）走 React 元素。
 *
 * 三条路径必须给出同样的文字、aria 和视觉。历史上 token 语法只认
 * `badge/icon/code` 三种 kind 与 `neutral/success/warning/danger` 四种 badge tone；
 * `info/accent` 是 AST 语义色，不在历史 token 语法里。未知 kind、超长/跨行、
 * 空 payload 都保持字面文本（惰性边界），不报错、不降级成别的组件。
 */
import { ICONS, TONES } from './iui-ast.js'

/** 历史 token 语法：kind/payload 边界与旧版逐字一致（payload 1–120 字、不跨行、不含花括号）。 */
export const INLINE_TOKEN = /\{\{(badge|icon|code):([^{}\n]{1,120}?)\}\}/gu

/** AST 的 TONES 是权威语义色；token 语法历史上只接受其中四种。 */
const HISTORICAL_BADGE_TONES = Object.freeze(['neutral', 'success', 'warning', 'danger'])
export const INLINE_BADGE_TONES = Object.freeze(TONES.filter((tone) => HISTORICAL_BADGE_TONES.includes(tone)))

/** 与 AST 的图标清单共用同一份来源；新增图标先加在 shared/iui-ast.js。 */
export const INLINE_ICON_NAMES = ICONS

/** 图标字形映射：AST/DOM/JSX 都从这里取，未知名称回落到 dot。 */
export const INLINE_ICON_GLYPHS = Object.freeze({
  check: '✓',
  alert: '!',
  dot: '•',
  'arrow-right': '→',
  spark: '✳',
  chart: '▤',
  layers: '▦',
  shield: '⛨',
  clock: '◷',
  inbox: '▣',
  info: 'ℹ',
})

/** 行内样式映射：两条渲染路径共用，DOM 侧直接赋值，JSX 侧原样作为 style。 */
export const INLINE_BADGE_STYLE = Object.freeze({ display: 'inline-block', padding: '0 6px', borderRadius: '999px', fontSize: '11px', lineHeight: '18px' })
export const INLINE_ICON_STYLE = Object.freeze({ margin: '0 2px' })
export const INLINE_CODE_STYLE = Object.freeze({ fontFamily: 'ui-monospace, monospace', fontSize: '12px', background: 'rgba(127,127,127,0.14)', borderRadius: '4px', padding: '0 4px' })

const BADGE_PAYLOAD = new RegExp('^(' + INLINE_BADGE_TONES.join('|') + '):([\\s\\S]+)$', 'u')

/**
 * 扫描一段文本里的全部 token。返回顺序即出现顺序；未知 token 不在结果里，
 * 调用方把它当普通文字保留。
 * @returns {Array<{kind: string, payload: string, token: string, start: number, end: number}>}
 */
export function scanInlineTokens(text) {
  const source = String(text ?? '')
  const pattern = new RegExp(INLINE_TOKEN.source, 'gu')
  const matches = []
  let match = pattern.exec(source)
  while (match !== null) {
    matches.push({ kind: match[1], payload: match[2], token: match[0], start: match.index, end: match.index + match[0].length })
    match = pattern.exec(source)
  }
  return matches
}

/**
 * 解析入口：把词法结果映射为 AST 节点（供 splitTrustedMarkdown 使用）。
 * 未知 kind 返回 null，调用方必须保留原文字。
 */
export function readInlineToken(kind, payload) {
  if (kind === 'icon') {
    const name = String(payload ?? '').trim()
    return { type: 'icon', props: { name, label: name } }
  }
  if (kind === 'code') return { type: 'code', props: { text: String(payload ?? '') } }
  if (kind === 'badge') {
    const raw = String(payload ?? '').trim()
    const match = BADGE_PAYLOAD.exec(raw)
    if (match !== null) return { type: 'badge', props: { tone: match[1], text: match[2].trim() } }
    return { type: 'badge', props: { tone: 'neutral', text: raw } }
  }
  return null
}

/**
 * 渲染描述：DOM 与 JSX 两条路径共用同一份文字/aria/样式/属性。
 * @returns {{kind: string, text: string, tone: string|null, attrs: object, style: object} | null}
 */
export function describeInlineNode(node) {
  const props = node?.props ?? {}
  if (node?.type === 'badge') {
    const tone = typeof props.tone === 'string' && props.tone !== '' ? props.tone : 'neutral'
    return {
      kind: 'badge',
      text: String(props.text ?? ''),
      tone,
      attrs: { 'data-iui-badge': tone },
      style: INLINE_BADGE_STYLE,
    }
  }
  if (node?.type === 'icon') {
    const name = String(props.name ?? '')
    return {
      kind: 'icon',
      text: Object.hasOwn(INLINE_ICON_GLYPHS, name) ? INLINE_ICON_GLYPHS[name] : INLINE_ICON_GLYPHS.dot,
      tone: null,
      attrs: {
        'data-iui-icon': name,
        role: 'img',
        'aria-label': String(props.label ?? props.name ?? ''),
      },
      style: INLINE_ICON_STYLE,
    }
  }
  if (node?.type === 'code') {
    return { kind: 'code', text: String(props.text ?? ''), tone: null, attrs: {}, style: INLINE_CODE_STYLE }
  }
  return null
}

/** token → 渲染描述；未知 kind 返回 null。 */
export function describeInlineToken(kind, payload) {
  const node = readInlineToken(kind, payload)
  return node === null ? null : describeInlineNode(node)
}

/** badge tone → [背景色, 文字色]；调色板由 renderer 提供（主题色），未知 tone 回落 neutral。 */
export function inlineBadgePaint(tone, palette) {
  return Object.hasOwn(palette, tone) ? palette[tone] : palette.neutral
}
