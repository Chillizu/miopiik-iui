// One-shot conversion of exported Markdown. No DOM, eval, model or DSH access.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readIuiDocument } from '../shared/iui-document.js'
import { parseLegacyMarks } from '../shared/legacy-marks.js'

function escape(value = '') {
  if (typeof value === 'object' || /\$state\./u.test(String(value))) throw Error('动态属性')
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('`', '&#96;').replaceAll('~', '&#126;')
}

// Emit only known tags and text nodes. Never splice a legacy expression into JS.
function html({ type, props: p, children }) {
  const content = children.map(html).join('')
  const label = escape(p.label ?? p.title)
  const note = escape(p.note ?? p.caption)
  const title = label ? '<strong>' + label + '</strong>' : ''
  switch (type) {
    case 'column': case 'grid': case 'row': case 'card': case 'views':
      return '<section>' + title + note + content + '</section>'
    case 'view': case 'details':
      return '<details><summary>' + label + '</summary>' + note + content + '</details>'
    case 'steps': return '<ol>' + content + '</ol>'
    case 'step': return '<li>' + title + ' ' + note + content + '</li>'
    case 'text': return '<p>' + escape(p.text) + content + '</p>'
    case 'metric': return '<p>' + label + ' <b>' + escape(p.value) + escape(p.unit) + '</b> ' + escape(p.delta) + '</p>'
    case 'progress': return '<p>' + label + ' ' + escape(p.value) + ' / ' + escape(p.max ?? 100) + '</p>'
    case 'table': {
      if (!Array.isArray(p.columns) || !Array.isArray(p.rows)) throw Error('动态表格')
      const row = (cells, tag) => '<tr>' + cells.map(v => '<' + tag + '>' + escape(v) + '</' + tag + '>').join('') + '</tr>'
      return '<table>' + (label ? '<caption>' + label + '</caption>' : '') + row(p.columns, 'th') +
        p.rows.map(cells => row(cells, 'td')).join('') + '</table>'
    }
    default: throw Error('需重写的组件 ' + type)
  }
}

function convertDocument(raw) {
  const doc = readIuiDocument(raw)
  const checked = doc.prepared?.checked
  if (!doc.ok || !checked?.ok || checked.degraded || doc.degraded?.length) throw Error('原文校验未通过')
  const { state, root, title } = checked.ast
  if (Object.keys(state).length) throw Error('含旧状态')
  const result = (title ? '<h3>' + escape(title) + '</h3>' : '') + html(root)
  if (result.length > 262144) throw Error('转换后超限')
  return result
}

const extensions = /(?:<\/?mi-(?!icon\b)|\smi-[\w-]+\s*=|\$state\.|\bmi-(?:flow|badge|metric|callout|progress|divider)\b)/iu

export function migrate(markdown, { fragments } = {}) {
  const lines = markdown.split(/(?<=\n)/u)
  const report = []
  for (let i = 0; i < lines.length; i++) {
    const entry = (status, reason) => report.push({ line: i + 1, status, reason })
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(lines[i].trimEnd())
    if (!open) {
      if (!/<mi-(?:tag|number|meter)\b/u.test(lines[i])) continue
      if (/^\s{4}|[`\\]/u.test(lines[i])) { entry('review', '可能是代码示例'); continue }
      const marks = parseLegacyMarks(lines[i]).filter(m => ['tag', 'number', 'meter'].includes(m.mark.kind))
      for (const { start, end, mark } of marks.reverse()) {
        const value = mark.kind === 'meter' ? mark.value + '%' : mark.text
        fragments?.push({ lang: 'inline', source: lines[i].slice(start, end), value })
        const literal = value.replace(/[!-/:-@[-`{-~]/gu, ch => '\\' + ch)
        lines[i] = lines[i].slice(0, start) + literal + lines[i].slice(end)
        entry('static', '行内读数转为文本')
      }
      if (/<mi-(?:tag|number|meter)\b/u.test(lines[i])) entry('review', '未识别的行内标记')
      continue
    }
    const lang = open[2].trim().toLowerCase()
    const close = new RegExp('^ {0,3}' + open[1][0] + '{' + open[1].length + ',}\\s*$')
    let j = i + 1
    while (j < lines.length && !close.test(lines[j])) j++
    if (j === lines.length) { entry('review', '围栏未闭合'); break }
    if (['html', 'iui-js', 'iui'].includes(lang)) {
      const raw = lines.slice(i + 1, j).join('')
      const source = raw.replace(/\r\n/gu, '\n').replace(/\n$/u, '')
      try {
        if (lang === 'iui') {
          const result = convertDocument(raw)
          fragments?.push({ lang, source, value: result })
          lines[i] = lines[i].replace(/iui/iu, 'html')
          lines.fill('', i + 1, j)
          lines[i + 1] = result + (raw.endsWith('\r\n') ? '\r\n' : '\n')
          entry('static', '保留内容，布局与交互简化')
        } else if (extensions.test(raw)) entry('review', '依赖旧 HTML 扩展')
        else if (lang === 'iui-js') {
          if (Buffer.byteLength(raw.trimEnd()) > 65536) throw Error('脚本超限')
          lines[i] = lines[i].replace(/iui-js/iu, 'html')
          fragments?.push({ lang, source })
          entry('converted', '仅更换围栏')
        }
      } catch (error) { entry('review', error.message) }
    }
    i = j
  }
  return { markdown: lines.join(''), report }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [input, output] = process.argv.slice(2)
  if (!input || process.argv.length > 4) throw Error('node tools/migrate-iui.mjs INPUT.md [NEW.md]')
  const result = migrate(readFileSync(input, 'utf8'))
  if (output) writeFileSync(output, result.markdown, { flag: 'wx', mode: 0o600 })
  console.log(JSON.stringify(result.report, null, 2))
  if (result.report.some(item => item.status === 'review')) process.exitCode = 2
}
