/**
 * Markdown 正文切分：把"受信 token"从普通 Markdown 里切出来，其余原样交给 MarkdownText。
 *
 * 只认受控标记，绝不把任意 HTML 当组件：
 *   - 块级：```iui 围栏（miopiik-ml 或 JSON AST）；```ink-view 仅历史只读兼容
 *   - 块级容错：模型忘了写围栏时，行首（缩进 0–3 列）独立出现的顶层 <ui>…</ui> 也按受控 ML 解析
 *     （仍走同一套 AST 校验；解析失败原样保留为文本，不执行任何 HTML）
 *   - 行内：{{badge:success:已实现}} / {{icon:check}} / {{code:iapi}}
 *
 * 设计约束：
 *   - 只做切分，不做 HTML/JS 解析；未知或格式不正确的 token 原样留在文本里；
 *   - 切分点只在标记边界，跨标记的 Markdown 结构（如跨越 token 的加粗）会各自渲染——已记录为限制；
 *   - 返回顺序即渲染顺序，保证"同一行文字混排"；
 *   - 代码区域（任意语言围栏、未闭合围栏、4 列缩进代码块、行内代码 span）里的 <ui> 与行内
 *     token 一律原样保留，不产生片段；
 *   - Markdown 容器（列表 / 引用）边界：只保证容器文本段原样渲染——列表/引用 marker 与缩进
 *     不被吃掉、块位置正确；不支持容器内嵌卡片，行首是 `- ` / `> ` 等 marker 时的 <ui>
 *     不识别为裸块，按普通文本渲染。容器内部的缩进代码/围栏仍按上面的代码区域规则保护。
 */

import { INLINE_TOKEN as INLINE_TOKEN_SOURCE, readInlineToken, scanInlineTokens } from './inline-tokens.js'

/** 兼容旧导出：受信行内 token 的词法与解析唯一来源是 shared/inline-tokens.js。 */
export const INLINE_TOKEN = INLINE_TOKEN_SOURCE
// 保留旧正则导出，实际切分由 scanFences 保留外层 Markdown 代码围栏。
export const BLOCK_FENCE = /^[ \t]{0,3}```(iui|ink-view|html)[ \t]*\r?\n([\s\S]*?)^[ \t]{0,3}```[ \t]*\r?$/gmu

const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)(\r?\n|$)/gmu
const TRUSTED_FENCE = /^(iui|ink-view|html)[ \t]*$/u
// 裸 <ui> 兜底识别：只认行首（允许行首空白），块内允许空行，配到最近的 </ui>。
// 若最近的 </ui> 之前又出现下一个 <ui\b 开标签，说明首个开标签没有闭合：首段按文本保留，
// 从下一处开标签重新扫描（不会吞掉后面合法的裸 UI）。没有 </ui> 就整段原样留文本。
// 单个裸 UI 原始长度超过 BARE_UI_MAX 视为未闭合、按文本保留，防病态输入。
const BARE_UI_MAX = 65536
const BLANK_LINE = /^[ \t]*\r?$/u
// 非段落块（标题、分隔线）之后可以直接接缩进代码：缩进代码只不能打断段落。
const BLOCK_END_LINE = /^ {0,3}(?:#{1,6}(?:[ \t]|$)|(?:\*[ \t]*){3,}$|(?:-[ \t]*){3,}$|(?:_[ \t]*){3,}$)/u

/** CommonMark 缩进代码行：按 4 列制表位（tab stop 4）计算行首缩进，>= 4 列才算代码。 */
function indentedCodeLine(line) {
  let column = 0
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (char === ' ') column += 1
    else if (char === '\t') column += 4 - (column % 4)
    else return column >= 4
  }
  return false // 纯空白行由 BLANK_LINE 处理，不算缩进代码行
}

/**
 * 行内代码 span：反引号串按 CommonMark 近似配对（闭合串长度必须相等；不跨空行，
 * 因为空行会结束段落，行内解析不再继续）。未闭合的反引号按字面处理。
 * @returns {Array<{start:number, end:number}>} 左闭右开区间
 */
function scanInlineCodeSpans(source) {
  const spans = []
  let index = 0
  while (index < source.length) {
    if (source[index] === '\\') {
      index += 2
      continue
    }
    if (source[index] !== '`') {
      index += 1
      continue
    }
    let open = 1
    while (source[index + open] === '`') open += 1
    let cursor = index + open
    let close = -1
    while (cursor < source.length) {
      const char = source[cursor]
      // 空行 = 段落边界：行内代码不能跨段落
      if (char === '\n' && /^[ \t]*\r?\n/u.test(source.slice(cursor + 1))) break
      if (char === '`') {
        let run = 1
        while (source[cursor + run] === '`') run += 1
        if (run === open) {
          close = cursor
          break
        }
        cursor += run
        continue
      }
      cursor += 1
    }
    if (close === -1) {
      index += open
      continue
    }
    spans.push({ start: index, end: close + open })
    index = close + open
  }
  return spans
}

/**
 * 缩进代码块（CommonMark 近似）：4 空格或 1 个 tab 起头，空行延续，非缩进行结束。
 * 缩进代码不能打断段落，所以只能从段首、空行之后或非段落块（标题/分隔线）之后开始。
 * @returns {Array<{start:number, end:number}>} 左闭右开区间
 */
function scanIndentedCodeBlocks(source) {
  const ranges = []
  let position = 0
  let openStart = -1
  let previousOpensCode = true
  while (position < source.length) {
    const newline = source.indexOf('\n', position)
    const lineEnd = newline === -1 ? source.length : newline
    const line = source.slice(position, lineEnd)
    const blank = BLANK_LINE.test(line)
    const indented = !blank && indentedCodeLine(line)
    if (indented && (openStart !== -1 || previousOpensCode)) {
      if (openStart === -1) openStart = position
    } else if (blank) {
      // 空行留在代码块内（若尚未开启，则只是普通空行）
    } else if (openStart !== -1) {
      ranges.push({ start: openStart, end: position })
      openStart = -1
    }
    previousOpensCode = blank || BLOCK_END_LINE.test(line)
    position = newline === -1 ? source.length : newline + 1
  }
  if (openStart !== -1) ranges.push({ start: openStart, end: source.length })
  return ranges
}

/** 一段文本里所有"代码区域"的区间：围栏在 splitMarkdown 里整段保留，这里只管段内代码。 */
function codeRanges(source) {
  if (source === '') return []
  return [...scanInlineCodeSpans(source), ...scanIndentedCodeBlocks(source)]
}

function overlapsCode(ranges, start, end) {
  for (const range of ranges) {
    if (start < range.end && end > range.start) return true
  }
  return false
}

function startsInCode(ranges, position) {
  for (const range of ranges) {
    if (position >= range.start && position < range.end) return true
  }
  return false
}

/** 从行首算起的前导空白列数（tab stop 4），用于判断是否达到缩进代码。 */
function leadingColumns(line) {
  let column = 0
  for (const char of line) {
    if (char === ' ') column += 1
    else if (char === '\t') column += 4 - (column % 4)
    else break
  }
  return column
}

/** 从 from 起（含）找下一个行首候选 <ui：行首缩进必须小于 4 列（4 列起是代码/示例文本，
 *  包括不能打断段落的段落续行），<ui 后必须是词边界（不是 <uix）。 */
function findBareUiStart(source, from) {
  let lineStart = from === 0 ? 0 : source.lastIndexOf('\n', from - 1) + 1
  while (lineStart < source.length) {
    const newline = source.indexOf('\n', lineStart)
    const lineEnd = newline === -1 ? source.length : newline
    const line = source.slice(lineStart, lineEnd)
    const match = /^[ \t]*<ui\b/u.exec(line)
    if (match !== null && leadingColumns(match[0]) < 4) {
      const start = lineStart + match[0].length - 3 // '<ui' 的起点
      if (start >= from) return start
    }
    if (newline === -1) return null
    lineStart = newline + 1
  }
  return null
}

/** 在 [from, until) 里找下一个 <ui\b 开标签（不限行首）。 */
function findNextUiOpen(source, from, until) {
  let position = source.indexOf('<ui', from)
  while (position !== -1 && position < until) {
    const after = source[position + 3]
    if (after === undefined || !/[0-9A-Za-z_]/u.test(after)) return position
    position = source.indexOf('<ui', position + 1)
  }
  return -1
}

/**
 * 裸 <ui> 兜底块：行首候选 + 最近 </ui>；块内允许空行。
 * 若最近 </ui> 之前又出现下一个开标签，则首个判为未闭合、按文本保留并从下一处开标签重扫；
 * 没有 </ui> 或超过 BARE_UI_MAX 也按文本保留（不吞后续正文）。
 * @returns {Array<{start:number, end:number}>} 原始区间的左闭右开区间（含 <ui…</ui>）
 */
function findBareUiBlocks(source, code) {
  const blocks = []
  let from = 0
  while (from < source.length) {
    const start = findBareUiStart(source, from)
    if (start === null) break
    if (startsInCode(code, start)) {
      from = start + 3
      continue
    }
    const close = source.indexOf('</ui>', start + 3)
    if (close === -1) break // 之后再无任何闭合标签，整段留文本
    if (close + 5 - start > BARE_UI_MAX) {
      from = start + 3
      continue
    }
    const nextOpen = findNextUiOpen(source, start + 3, close)
    if (nextOpen !== -1) {
      // 首个开标签未闭合：从下一个开标签重扫，前面的内容留在文本里
      from = nextOpen
      continue
    }
    blocks.push({ start, end: close + 5 })
    from = close + 5
  }
  return blocks
}

function scanFences(source) {
  const fences = []
  let open = null
  for (const match of source.matchAll(FENCE_LINE)) {
    const [line, marker, info, newline] = match
    if (open !== null) {
      if (marker[0] === open.marker[0] && marker.length >= open.marker.length && /^[ \t]*$/u.test(info)) {
        open.contentEnd = match.index
        open.end = match.index + line.length - newline.length
        open = null
      }
      continue
    }
    if (marker[0] === '`' && info.includes('`')) continue
    const trusted = marker === '```' && newline !== '' ? TRUSTED_FENCE.exec(info) : null
    open = {
      marker,
      lang: trusted?.[1] ?? null,
      start: match.index,
      contentStart: match.index + line.length,
      contentEnd: null,
      end: null,
    }
    fences.push(open)
  }
  return fences
}

/**
 * @param text 模型输出的正文
 * @returns {Array<{kind:'text', text:string} | {kind:'block', raw:string} | {kind:'inline', node:object}>}
 */
export function splitTrustedMarkdown(text) {
  return splitMarkdown(text, true)
}

function pushInlineTokens(text, pushText, parts) {
  if (text === '') return
  // 行内代码/缩进代码里的 token 原样保留，不切分
  const code = codeRanges(text)
  let cursor = 0
  for (const match of scanInlineTokens(text)) {
    if (overlapsCode(code, match.start, match.end)) continue
    const node = readInlineToken(match.kind, match.payload)
    if (node === null) continue
    pushText(text.slice(cursor, match.start))
    parts.push({ kind: 'inline', node })
    cursor = match.end
  }
  pushText(text.slice(cursor))
}

/** 是否含任何受信标记（用于快速路径：没有标记时行为与原生完全一致）。 */
export function hasTrustedMarkup(text) {
  return splitTrustedMarkdown(text).some((part) => part.kind !== 'text')
}

/** 块级专用切分：只按闭合围栏/行首裸 <ui> 分段，行内 token 保持字面量留在文本段里，
 *  交给 fork 层的「先原生渲染后 DOM 嫁接」（跨 token 完整性根修）。
 *  其他语言的代码围栏内的内容一律原样保留，不识别。 */
export function splitTrustedBlocks(text, { includeOpenIui = false } = {}) {
  return splitMarkdown(text, false, includeOpenIui)
}

function splitMarkdown(text, splitInline, includeOpenIui = false) {
  const source = String(text ?? '')
  // 无围栏、无裸 UI，且（块级或没有行内 token）时整段原样返回，避免常见的纯文本路径做案头工作。
  if (!source.includes('```') && !source.includes('<ui') && (!splitInline || !source.includes('{{'))) {
    return [{ kind: 'text', text: source }]
  }
  const parts = []
  const pushText = (value) => {
    if (value === '') return
    const last = parts[parts.length - 1]
    if (last?.kind === 'text') last.text += value
    else parts.push({ kind: 'text', text: value })
  }
  const pushPlainText = splitInline ? (value) => pushInlineTokens(value, pushText, parts) : pushText
  const pushPlain = (plain) => {
    if (plain === '') return
    const code = codeRanges(plain)
    let innerCursor = 0
    for (const block of findBareUiBlocks(plain, code)) {
      pushPlainText(plain.slice(innerCursor, block.start))
      parts.push({ kind: 'block', raw: plain.slice(block.start, block.end), lang: 'ml-bare' })
      innerCursor = block.end
    }
    pushPlainText(plain.slice(innerCursor))
  }

  let cursor = 0
  for (const fence of scanFences(source)) {
    pushPlain(source.slice(cursor, fence.start))
    if (fence.lang !== null && fence.end !== null) {
      parts.push({ kind: 'block', raw: source.slice(fence.contentStart, fence.contentEnd), lang: fence.lang })
    } else if (includeOpenIui && fence.lang === 'iui') {
      parts.push({ kind: 'block', raw: source.slice(fence.contentStart), lang: fence.lang, open: true })
    } else {
      pushText(source.slice(fence.start, fence.end ?? source.length))
    }
    cursor = fence.end ?? source.length
  }
  pushPlain(source.slice(cursor))
  return parts.length === 0 ? [{ kind: 'text', text: source }] : parts
}

/**
 * 流式增量：识别文本尾部未闭合的 iui 围栏。
 * fork 层在每个流式分片后调用：pre 交给原生 Markdown，live 交给 renderBlockStreaming。
 * @returns {{pre: string, live: string, hasOpen: boolean}}
 */
export function splitStreamingFence(text) {
  const source = String(text ?? '')
  const last = scanFences(source).at(-1)
  if (last?.lang !== 'iui' || last.end !== null) return { pre: source, live: '', hasOpen: false }
  return { pre: source.slice(0, last.start), live: source.slice(last.contentStart), hasOpen: true }
}

/**
 * DOM 级行内嫁接（跨 token 完整性根修）：
 * 让原生 Markdown 先渲染完整文本——加粗/斜体/选中复制/阅读顺序跨 token 保留，
 * 再把叶子文本节点里的受信 token 原位替换为组件 DOM。
 * 幂等：嫁接产物带 data-miopiik-graft 标记，重复调用只处理新增文本；
 * code/pre/script/style 内的 token 保持字面（不识别）。
 * @param {Element} root 原生 Markdown 渲染结果的根
 * @param {(kind: 'badge'|'icon'|'code', payload: string) => Element|null} build 组件 DOM 工厂
 * @returns {number} 本次嫁接的 token 数
 */
export function graftTrustedInline(root, build) {
  if (root === null || root === undefined || typeof root.querySelectorAll !== 'function' || typeof build !== 'function') return 0
  if (typeof document === 'undefined' || document === null || typeof document.createDocumentFragment !== 'function') return 0
  let count = 0
  const SKIP = new Set(['CODE', 'PRE', 'SCRIPT', 'STYLE', 'TEXTAREA'])
  const graftText = (textNode) => {
    const text = String(textNode.nodeValue ?? '')
    const matches = scanInlineTokens(text)
    if (matches.length === 0) return
    const frag = document.createDocumentFragment()
    let cursor = 0
    for (const match of matches) {
      if (match.start > cursor) frag.appendChild(document.createTextNode(text.slice(cursor, match.start)))
      const node = build(match.kind, match.payload)
      if (node !== null && node !== undefined) {
        if (typeof node.setAttribute === 'function') node.setAttribute('data-miopiik-graft', match.kind)
        frag.appendChild(node)
      } else {
        // 工厂拒绝时保留原文字，未知/不可渲染 token 不丢内容。
        frag.appendChild(document.createTextNode(match.token))
      }
      count += 1
      cursor = match.end
    }
    if (cursor < text.length) frag.appendChild(document.createTextNode(text.slice(cursor)))
    if (textNode.parentNode !== null) textNode.parentNode.replaceChild(frag, textNode)
  }
  const walk = (element) => {
    for (const child of Array.from(element.childNodes)) {
      if (child.nodeType === 3) graftText(child)
      else if (child.nodeType === 1 && !SKIP.has(String(child.tagName ?? '').toUpperCase()) && child.getAttribute?.('data-miopiik-graft') === null) walk(child)
    }
  }
  walk(root)
  return count
}
