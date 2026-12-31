import test from 'node:test'
import assert from 'node:assert/strict'

import { parseInlineMarks } from '../shared/inline-marks.js'
import { ICONS } from '../shared/iui-ast.js'
import { IUI_CHARTER, IUI_SYNTAX_REFERENCE } from '../legacy-index.js'

test('行内 HTML 可与原文无空格相连，兼容模型生成的弯引号及不同属性顺序', () => {
  const text = '登录<mi-tag shape=“pill” tone=“success”>已上线</mi-tag>，还在<mi-tag tone=warning shape=box>联调</mi-tag>。<mi-icon name=“clock”></mi-icon>三点再看。'
  const pieces = parseInlineMarks(text)
  assert.deepEqual(pieces.map(({ mark }) => [mark.kind, mark.text, mark.tone, mark.shape, mark.name]), [
    ['tag', '已上线', 'success', 'pill', undefined],
    ['tag', '联调', 'warn', 'box', undefined],
    ['icon', '', undefined, undefined, 'clock'],
  ])
  assert.equal(text.slice(pieces[0].end, pieces[1].start), '，还在')
  assert.equal(text.slice(pieces[2].end), '三点再看。')
})

test('内置路径覆盖历史图标。标签、高亮、数字与进度读取有限属性', () => {
  for (const name of [...ICONS, 'calendar', 'star', 'pin', 'flag', 'x', 'drop', 'milk', 'bean', 'leaf', 'sun', 'moon', 'bolt']) {
    const { mark } = parseInlineMarks(`<mi-icon label='含义' name="${name}"/>`)[0]
    assert.equal(mark.name, name)
    assert.ok(IUI_SYNTAX_REFERENCE.includes(name), name)
    assert.equal(mark.label, '含义')
  }
  const marks = parseInlineMarks('<mark>注意</mark><mi-number tone=green>12.3</mi-number><mi-meter value=0/><mi-meter value="10.5%"></mi-meter><mi-meter value="100"/>')
  assert.deepEqual(marks.map(x => x.mark.kind), ['mark', 'number', 'meter', 'meter', 'meter'])
  assert.equal(marks[1].mark.tone, 'success')
  assert.deepEqual(marks.slice(2).map(x => x.mark.value), [0, 10.5, 100])
  const caption = parseInlineMarks('<mi-icon name="clock">明天下午三点</mi-icon><mi-meter value="65">65%</mi-meter>')
  assert.deepEqual(caption.map(x => x.mark.text), ['明天下午三点', '65%'])
  for (const name of ['mi-icon', 'mi-tag', 'mark', 'mi-number', 'mi-meter']) assert.ok(IUI_CHARTER.includes(name))
  assert.match(IUI_CHARTER, /Markdown 正文.*mi-meter.*0–100.*mi-icon.*name/u)
  assert.match(IUI_CHARTER, /其余 HTML 只在 html 围栏内渲染/u)
  assert.match(IUI_SYNTAX_REFERENCE, /mi-tag.*pill.*box.*mi-meter.*tone/u)
})

test('非法属性、未闭合、空值、越界及其他 HTML 均留在正文，合法相邻标记独立显示', () => {
  const malformed = [
    '<mark id="x">x</mark>', '<mark style="display:none">x</mark>',
    '<mi-tag onclick="run()">x</mi-tag>', '<mi-tag tone="__proto__">x</mi-tag>',
    '<mi-tag constructor="x">x</mi-tag>', '<mi-icon name="toString"/>',
    '<mi-icon name="clock" href="https://example.com"/>', '<mi-tag shape="big">x</mi-tag>',
    '<mi-tag tone="warn" tone="success">x</mi-tag>', '<mi-tag tone="">x</mi-tag>',
    '<span>x</span>', '{{badge:success|x}}', '<mi-tag>  </mi-tag>', '<mi-tag>还没写完',
    '<mi-icon name=clock>', '<mark>x\ny</mark>', '<mi-tag>' + 'a'.repeat(161) + '</mi-tag>',
    ...['101', '-1', '0x12', 'NaN', '10vw', '20;color:red', '1e3'].map(x => `<mi-meter value="${x}"/>`),
  ]
  for (const raw of malformed) {
    const result = parseInlineMarks(raw + '<mark>保留</mark>')
    assert.deepEqual(result.map(x => x.start), [raw.length], raw)
  }
  assert.equal(parseInlineMarks('<mark>字</mark>'.repeat(5000)).length, 80)
})

test('Lucide catalog resolves locally, keeps aliases and rejects arbitrary names', async () => {
  const { iconSpec } = await import('../shared/inline-marks.js')
  const { LUCIDE_NAMES } = await import('../shared/lucide-data.js')
  const names = LUCIDE_NAMES.split(' ')
  assert.equal(new Set(names).size, 2228)
  for (const name of names) {
    const [size, parts] = await iconSpec(name)
    assert.equal(size, 24, name)
    assert.ok(parts.length, name)
  }
  assert.deepEqual(await iconSpec('FolderPlus'), await iconSpec('folder-plus'))
  assert.deepEqual(await iconSpec('lucide-zoom-in'), await iconSpec('zoom-in'))
  assert.equal(await iconSpec('__proto__'), undefined)
  assert.equal(await iconSpec('not-here'), undefined)
  assert.equal(parseInlineMarks('<mi-icon name="pencil-line"></mi-icon>').length, 1)
})
