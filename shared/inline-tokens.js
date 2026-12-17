/**
 * IUI 块内行内组件的文字、图标与样式映射。
 * 只服务 iui AST 内的 badge/icon/code 节点；正文里的旧 {{...}} token 不再扫描。
 */
import { ICONS } from './iui-ast.js'

/** 与 AST 的图标清单共用同一份来源；新增图标先加在 shared/iui-ast.js。 */
export const INLINE_ICON_NAMES = ICONS

/** 图标字形映射：未知名称回落到 dot。 */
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

export const INLINE_BADGE_STYLE = Object.freeze({ display: 'inline-block', padding: '0 6px', borderRadius: '999px', fontSize: '11px', lineHeight: '18px' })
export const INLINE_ICON_STYLE = Object.freeze({ margin: '0 2px' })
export const INLINE_CODE_STYLE = Object.freeze({ fontFamily: 'ui-monospace, monospace', fontSize: '12px', background: 'rgba(127,127,127,0.14)', borderRadius: '4px', padding: '0 4px' })

/**
 * 渲染描述：块内行内组件的文字/aria/样式。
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

/** badge tone → [背景色, 文字色]；调色板由 renderer 提供（主题色），未知 tone 回落 neutral。 */
export function inlineBadgePaint(tone, palette) {
  return Object.hasOwn(palette, tone) ? palette[tone] : palette.neutral
}
