import test from 'node:test'
import assert from 'node:assert/strict'
import { IUI_PROMPT_EXAMPLES } from '../../examples.js'
import { iuiBlocks } from '../helpers/fences.js'
import { dumpDom, findChromium, renderPage } from './harness.js'

test('示例里的可移动点：键盘推进到圆周，边界命中，方向、复位和流式只读', { skip: !findChromium() }, () => {
  const source = iuiBlocks(IUI_PROMPT_EXAMPLES.find(example => example.includes('drag="')))[0].raw
  const run = `
    ;(async () => {
      const host = document.getElementById('root')
      const ui = plugin.factory(name => name === 'react' ? React : primitives)
      const source = ${JSON.stringify(source)}
      const tick = () => new Promise(resolve => setTimeout(resolve, 10))
      const point = () => host.querySelector('[data-iui-point]')
      mountElement(ui.renderBlockStreaming(source), host)
      await tick()
      const locked = !point()
      mountElement(ui.renderBlock(source), host)
      await tick()
      const touch = new TouchEvent('touchstart', { touches: [new Touch({ identifier: 2, target: point() })], cancelable: true, bubbles: true })
      point().dispatchEvent(touch)
      if (!touch.defaultPrevented) throw Error('拖动点未拦截浏览器原生手势')
      const rows = []
      const log = () => {
        const mark = point().querySelector('circle')
        rows.push([+mark.getAttribute('cx'), +mark.getAttribute('cy'), host.textContent.includes('已入镜')])
      }
      async function press(key, shiftKey) {
        point().dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }))
        await tick()
      }
      log()
      for (let i = 0; i < 7; i++) await press('ArrowRight', true)
      await press('ArrowRight', false)
      log()
      await press('ArrowRight', false)
      log()
      await press('ArrowUp', false)
      log()
      host.querySelector('[data-iui-action="reset"]').click()
      await tick()
      log()
      document.body.textContent = 'RESULT' + JSON.stringify([locked,rows,failures])
    })().catch(err => { document.body.textContent = 'ERROR ' + String(err) })`
  const html = dumpDom(renderPage(run, { width: 280 }), 'drawing-point')
  const json = html.match(/RESULT(.*)<\/body>/u)?.[1]
  assert.ok(json, html.slice(-280))
  assert.deepEqual(JSON.parse(json), [true, [
    [48, 80, false], [119, 80, false], [120, 80, true], [120, 79, false], [48, 80, false],
  ], []])
})

test('动态整句与行内拼接跟随按钮改变，普通说明里的引用保持字面', { skip: !findChromium() }, () => {
  const source = `<ui fallback="排队试算"><state name="n" value="0"/>
    <state name="latest" value='"进度"'/>
    <derive name="status" expr="$state.n == 0 ? '待播' : '暂停'"/>
    <text text="$state.latest + ' — ' + $state.status"/>
    <p><text text="$state.n == 0 ? '开始' : '已打断'"/></p>
    <text text="这里的 $state.n 是变量名"/>
    <button label="我开口" action="set" bind="$state.n" value="1"/></ui>`
  const run = `
    ;(async () => {
      const host = document.getElementById('root')
      const ui = plugin.factory(name => name === 'react' ? React : primitives)
      mountElement(ui.renderBlock(${JSON.stringify(source)}), host)
      const before = host.textContent
      host.querySelector('button').click()
      await new Promise(r => setTimeout(r, 25))
      document.body.textContent = 'RESULT' + JSON.stringify([before,host.textContent,failures])
    })().catch(err => { document.body.textContent = 'ERROR ' + String(err) })`
  const html = dumpDom(renderPage(run, { width: 360 }), 'drawing-readout')
  const json = html.match(/RESULT(.*)<\/body>/u)?.[1]
  assert.ok(json, html.slice(-280))
  const [before, after, errors] = JSON.parse(json)
  assert.deepEqual(errors, [])
  assert.match(before, /进度 — 待播开始这里的 \$state.n/)
  assert.match(after, /进度 — 暂停已打断这里的 \$state.n/)
})

test('圆点中央的文字不会拦截拖动，JSON 字符串按钮可以翻面再合上', { skip: !findChromium() }, () => {
  const source = `<ui fallback="试一试">
    <state name="p" value="[90,60]"/><state name="face" value='"front"'/>
    <drawing width="180" height="120" label="位置">
      <circle at="$state.p" drag="座位" r="12" fill="accent"/>
      <label at="$state.p" dy="4" text="你" size="12" align="middle" fill="surface"/>
    </drawing>
    <button when="$state.face == 'front'" label="翻开" action="set" bind="$state.face" value='"back"'/>
    <button when="$state.face == 'back'" label="合上" action="set" bind="$state.face" value='"front"'/>
  </ui>`
  const run = `
    ;(async () => {
      const host = document.getElementById('root')
      const ui = plugin.factory(name => name === 'react' ? React : primitives)
      ui.apply({effect(){}, slots:{inject(name, register){register()}, register(){}}})
      mountElement(ui.renderBlock(${JSON.stringify(source)}), host)
      const rect = host.querySelector('[data-iui-point] circle').getBoundingClientRect()
      const target = document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2)
      const labels = []
      for (let i=0; i<3; i++) {
        const button = host.querySelector('[data-iui-action]')
        labels.push(button.textContent)
        button.click()
        await new Promise(resolve => setTimeout(resolve, 15))
      }
      document.body.textContent = 'RESULT' + JSON.stringify([!!target.closest('[data-iui-point]'), labels, failures])
    })().catch(err => { document.body.textContent = 'ERROR ' + String(err) })`
  const html = dumpDom(renderPage(run, { width: 320 }), 'drawing-overlay')
  const json = html.match(/RESULT(.*)<\/body>/u)?.[1]
  assert.ok(json, html.slice(-280))
  assert.deepEqual(JSON.parse(json), [true, ['翻开', '合上', '翻开'], []])
})
