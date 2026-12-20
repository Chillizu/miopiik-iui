import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepareIuiDocument, readIuiDocument } from '../../shared/iui-document.js'
import { findChromium, renderPage, dumpDom } from './harness.js'

// 从 Vercel DeepSeek 1214 的原始回答中只取围栏，保留模型实际写出的非标准属性。
const source = readFileSync(new URL('../fixtures/offset-1214.ml', import.meta.url), 'utf8')

test('字幕容错实样在流式和完整校验中保留全部标注、选项和读数', () => {
  const doc = readIuiDocument(source)
  assert.deepEqual(doc.degraded, [])
  assert.deepEqual(doc.prepared.checked.diagnostics, [])
  assert.equal(doc.prepared.checked.degraded, 0)
  assert.equal(doc.prepared.checked.derivePlan.length, 2)
  const live = readIuiDocument(source, 'live')
  assert.ok(live.ok)
  assert.deepEqual(live.degraded, [])
  const { checked } = prepareIuiDocument(live.doc, true)
  assert.equal(checked.degraded, 0)
  assert.deepEqual(checked.diagnostics, [])
})

test('在对话里试字幕偏差，1、2、9、10 帧的边界和帧率切换均生效', { skip: !findChromium() }, () => {
  const run = `
    ;(async () => {
      const host = document.getElementById('root')
      const ui = plugin.factory(name => name === 'react' ? React : primitives)
      mountElement(ui.renderBlock(${JSON.stringify(source)}), host)
      const rows = []
      const tick = () => new Promise(resolve => setTimeout(resolve, 15))
      await tick()
      for (const n of [1,2,9,10]) {
        const slider = host.querySelector('input[type=range]')
        slider.value = String(n)
        slider.dispatchEvent(new Event('input', { bubbles: true }))
        slider.dispatchEvent(new Event('change', { bubbles: true }))
        await tick()
        rows.push(host.querySelector('[data-iui-callout]')?.textContent ?? 'missing')
      }
      const before = host.textContent
      ;[...host.querySelectorAll('button')].find(b => b.textContent.trim() === '60').click()
      await tick()
      document.body.textContent = 'RESULT' + JSON.stringify([rows,before,host.textContent,failures])
    })().catch(err => { document.body.textContent = 'ERROR ' + String(err) })`
  const html = dumpDom(renderPage(run, { width: 360 }), 'offset-1214')
  const json = html.match(/RESULT(.*)<\/body>/u)?.[1]
  assert.ok(json, html.slice(-280))
  const [rows,before,after,failures] = JSON.parse(json)
  assert.deepEqual(failures, [])
  assert.deepEqual(rows.map(row => row.split(' 帧')[0]), ['0–1','2–9','2–9','10'])
  assert.match(before, /333/)
  assert.match(after, /167/)
})
