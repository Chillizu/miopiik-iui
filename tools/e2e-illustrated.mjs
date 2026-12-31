/**
 * Offline portal regression, using React DOM in place of the mini React test double.
 * npm install --prefix .dsh/tmp/node-art --ignore-scripts react@18.3.1 react-dom@18.3.1
 * node tools/e2e-illustrated.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CHROMIUM, loadPlaywright } from './dev-env.mjs'

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const browser = await loadPlaywright().chromium.launch({ executablePath: CHROMIUM })
try {
  const page = await browser.newPage({ viewport: { width: 680, height: 820 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  await page.setContent('<main></main>')
  for (const name of ['react', 'react-dom']) {
    await page.addScriptTag({ content: source('.dsh/tmp/node-art/node_modules/' + name + '/umd/' + name + '.production.min.js') })
  }
  await page.evaluate(() => {
    const root = ReactDOM.createRoot(document.querySelector('main'))
    window.__ModuleLoader__ = { load(mod) {
      const ui = mod.factory(name => ({ react: React, 'react-dom': ReactDOM })[name])
      window.render = html => root.render(ui.renderHtmlBlock(html))
    } }
  })
  await page.addScriptTag({ content: source('client.js') })
  async function render(html, count) {
    await page.evaluate(value => window.render(value), html)
    await page.waitForFunction(n => document.querySelector('iframe')?.contentDocument
      ?.querySelectorAll('path[data-iui-diagram-edge-index]').length === n, count, { timeout: 4000 })
    assert.equal(await page.locator('iframe').getAttribute('sandbox'), 'allow-same-origin')
    assert.equal(await page.locator('iframe').getAttribute('data-iui-degraded'), '0')
  }
  async function geometry() {
    return page.evaluate(() => {
      const doc = document.querySelector('iframe').contentDocument
      const nodes = Array.from(doc.querySelectorAll('[data-iui-diagram-node]'), el => el.getBoundingClientRect())
      const paths = doc.querySelectorAll('path[data-iui-diagram-edge-index]')
      for (const path of paths) {
        const matrix = path.getScreenCTM()
        const length = path.getTotalLength()
        for (let i = 0; i <= length; i++) {
          const { x, y } = path.getPointAtLength(i).matrixTransform(matrix)
          if (nodes.some(b => x > b.left && x < b.right && y > b.top && y < b.bottom)) throw Error('edge crosses node')
        }
      }
      const scroll = doc.querySelector('.miopiik-diagram-scroll')
      return [nodes.length, paths.length, scroll.scrollWidth <= scroll.clientWidth, doc.body.scrollWidth <= doc.body.clientWidth]
    })
  }
  const coffee = source('docs/examples/coffee.html')
  await render(coffee, 4)
  assert.deepEqual(await geometry(), [5, 4, true, true])
  await page.evaluate(() => {
    const doc = document.querySelector('iframe').contentDocument
    window.cup = doc.querySelector('#latte')
    doc.querySelector('input').focus()
  })
  for (const [key, y] of [['Home', '68'], ['End', '23']]) {
    await page.keyboard.press(key)
    assert.deepEqual(await page.evaluate(() => Array.from(document.querySelector('iframe').contentDocument
      .querySelectorAll('use[mi-y]'), el => el.getAttribute('y'))), [y, y])
  }
  await page.setViewportSize({ width: 320, height: 820 })
  await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
  await page.waitForFunction(() => {
    const frame = document.querySelector('iframe')
    const doc = frame.contentDocument
    const edge = doc.querySelector('svg[role=img]')
    return frame.contentWindow.getComputedStyle(doc.body).colorScheme === 'dark'
      && Math.abs(edge.viewBox.baseVal.width - edge.getBoundingClientRect().width) < 1
  })
  assert.deepEqual(await geometry(), [5, 4, true, true])
  assert.deepEqual(await page.evaluate(() => {
    const doc = document.querySelector('iframe').contentDocument
    const read = () => doc.querySelector('output').textContent
    const before = read()
    doc.querySelector('button').click()
    return [before, read(), window.cup === doc.querySelector('#latte')]
  }), ['165 ml', '135 ml', true])

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await render(source('docs/examples/valley.html'), 0)
  assert.deepEqual(await page.evaluate(() => {
    const doc = document.querySelector('iframe').contentDocument
    const input = doc.querySelector('#trip')
    const wheels = doc.querySelector('[mi-rotate]')
    const cabin = wheels.parentElement
    const direction = doc.querySelector('[mi-if]')
    const initial = input.value
    const failures = []
    for (let step = 0; step <= 100; step++) {
      input.value = String(step)
      input.dispatchEvent(new Event('input', { bubbles: true }))
      // Check against the control points of the quadratic path, independently of mi-calc.
      const t = step / 100, u = 1 - t
      const x = u*u*85 + 2*t*u*450 + t*t*815
      const y = u*u*112 + 2*t*u*230 + t*t*56
      const angle = Math.atan2((230-112)*u + (56-230)*t, 365) * 180 / Math.PI
      const pos = cabin.transform.baseVal.getItem(0).matrix
      const turn = wheels.transform.baseVal.getItem(0).angle
      const slope = Number(doc.querySelector('.readout mi-value').textContent)
      if (Math.hypot(pos.e - x, pos.f - y) > .001 || Math.abs(turn - angle) > .001 ||
        Math.abs(slope + angle) > .05001 || pos.b !== 0 || pos.c !== 0) failures.push(step)
    }
    doc.querySelector('input[type=checkbox]').click()
    const shown = !direction.hasAttribute('hidden')
    doc.querySelector('button').click()
    return [failures, shown, direction.hasAttribute('hidden'), input.value === initial,
      doc.body.scrollWidth <= doc.body.clientWidth]
  }), [[], true, true, true, true])
  await render(source('docs/examples/charge.html'), 1)
  assert.deepEqual(await geometry(), [2, 1, true, true])
  assert.deepEqual(await page.evaluate(() => {
    const frame = document.querySelector('iframe')
    const doc = frame.contentDocument
    const path = doc.querySelector('[mi-draw]')
    const input = doc.querySelector('input')
    input.value = '100'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return [path.getAttribute('stroke-dashoffset'), doc.querySelector('[mi-opacity]').getAttribute('opacity'),
      frame.contentWindow.getComputedStyle(path).transitionDuration]
  }), ['0', '1', '0s'])
  await render(`
    <mi-diagram>
      <mi-lane label="输入"><mi-node id="point" label="位置">
        <svg viewBox="0 0 100 50"><circle mi-drag="pos" r="7" cx="35" cy="22"/></svg>
        <mi-value expr="at($state.pos,0)"></mi-value>
        <label><input name="more" type="checkbox">说明</label>
        <div mi-if="$state.more" style="height:80px">横向移动</div>
      </mi-node></mi-lane>
      <mi-lane label="输出"><mi-node id="result" label="读数"></mi-node></mi-lane>
      <mi-edge from="point" to="result"></mi-edge>
    </mi-diagram>`, 1)
  const oldPath = await page.evaluate(() => {
    const doc = document.querySelector('iframe').contentDocument
    const d = doc.querySelector('path[data-iui-diagram-edge-index]').getAttribute('d')
    doc.querySelector('input').click()
    doc.querySelector('circle').focus()
    return d
  })
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(before => {
    const doc = document.querySelector('iframe').contentDocument
    return doc.querySelector('mi-value').textContent === '36'
      && doc.querySelector('path[data-iui-diagram-edge-index]').getAttribute('d') !== before
  }, oldPath, { timeout: 3000 })
  assert.deepEqual(await geometry(), [2, 1, true, true])
  await render(`
    <input name="zoom" type="range" min="0" max="2" value="2">
    <svg viewBox="0 0 100 100" width="200">
      <g mi-scale="$state.zoom"><circle mi-drag="point" cx="10" cy="10" r="4"/></g>
    </svg><mi-value expr="at($state.point,0)"></mi-value>`, 0)
  const zoom = value => page.evaluate(v => {
    const input = document.querySelector('iframe').contentDocument.querySelector('input')
    input.value = v
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
  const readPoint = () => page.evaluate(() => document.querySelector('iframe').contentDocument.querySelector('mi-value').textContent)
  const [x, y] = await page.evaluate(() => {
    const frame = document.querySelector('iframe')
    const box = frame.getBoundingClientRect()
    const handle = frame.contentDocument.querySelector('circle').getBoundingClientRect()
    return [box.x + handle.x + handle.width / 2, box.y + handle.y + handle.height / 2]
  })
  await page.mouse.move(x, y)
  await page.mouse.down()
  await zoom(0)
  await page.mouse.move(x + 20, y)
  assert.equal(await readPoint(), '10')
  await zoom(2)
  await page.mouse.move(x + 40, y)
  await page.mouse.up()
  assert.equal(await readPoint(), '20')
  await render(coffee, 4)
  assert.deepEqual(errors, [])
  console.log('Illustrated diagrams: React portals, geometry, bindings, reset, theme and document changes passed')
} finally {
  await browser.close()
}
