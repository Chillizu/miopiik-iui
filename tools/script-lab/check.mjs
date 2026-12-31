// Extra Linux integration check, independent of the portable node --test suite.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { replay } from './replay.mjs'

const fixture = [
  '```html',
  '<button class="mi-primary">点一次</button><output>0</output>',
  '<script>',
  'const output = document.querySelector("output")',
  'document.querySelector("button").onclick = () => output.value = "1"',
  '</script>',
  '```',
].join('\n')

for (const dark of [false, true]) {
  await replay(fixture, async ({ page, frame }) => {
    assert.equal(await page.locator('iframe').getAttribute('sandbox'), 'allow-scripts')
    assert.equal(await page.locator('iframe').evaluate(f => f.contentDocument), null)
    const decisions = await page.evaluate(() => [
      '<!-- <script>0</script> -->',
      '<code>&lt;script&gt;alert(1)&lt;/script&gt;</code>',
      '<script type="application/json">{"x":1}</script>',
      '<script src="https://example.invalid/x.js"></script>',
      '<textarea><script>1</script></textarea>',
      '<input data-onclick="0">',
      '<button onclick="this.disabled=true">Click</button>',
      '<!doctype html><html><body><SCRIPT type="Text/JavaScript">0</SCRIPT></body></html>',
    ].map(needsScriptPanel))
    assert.deepEqual(decisions, [false, false, false, false, false, false, true, true])
    const ignored = await page.evaluate(() => [
      '<svg viewBox="0 0 2 2" onload="alert(0)"></svg>',
      '<svg viewBox="0 0 2 2"><script>1</script></svg>',
      '<svg viewBox="0 0 2 2"></svg> ordinary prose',
      '<div><svg viewBox="0 0 2 2"></svg><button>Click</button></div>',
      '<svg viewBox="0 0 2 2"><path/>',
    ].every(markup => !staticFigure(document, markup)))
    assert.ok(ignored)
    const status = await frame.locator('body').evaluate(el => ({
      origin: window.origin, color: getComputedStyle(el).color, scheme: getComputedStyle(el).colorScheme,
      csp: document.querySelector('meta[http-equiv]').content,
    }))
    assert.equal(status.origin, 'null')
    assert.equal(status.scheme, dark ? 'dark' : 'light')
    assert.equal(status.color, await page.locator('body').evaluate(el => getComputedStyle(el).getPropertyValue('--dsw-alias-label-primary').trim()))
    assert.match(status.csp, /connect-src 'none'/u)
    assert.match(status.csp, /worker-src 'none'/u)
    const pair = await frame.locator('button').evaluate(el => {
      const style = getComputedStyle(el)
      return [style.backgroundColor, style.color]
    })
    const expected = await page.locator('body').evaluate(el => ['--dsw-alias-brand-primary', '--dsw-alias-label-primary-foreground']
      .map(token => getComputedStyle(el).getPropertyValue(token).trim()))
    assert.deepEqual(pair, expected)
    assert.notEqual(pair[0], pair[1])
    await frame.locator('button').click()
    assert.equal(await frame.locator('output').innerText(), '1')
    console.log('OK', status.scheme, status.color, 'opaque origin, local click')
  }, { width: dark ? 320 : 720, dark })
}

const inline = [
  '```html',
  '<input name="minutes" type="range" min="0" max="60" value="0" oninput="this.nextElementSibling.value = this.value * 2"><output>0</output>',
  '<script>dsh.copy("no user action")</script>',
  '```',
].join('\n')
await replay(inline, async ({ page, frame }) => {
  const status = await frame.locator('body').evaluate(() => {
    let parentBlocked = false
    try { void parent.document } catch { parentBlocked = true }
    return [parentBlocked, Object.isFrozen(window.dsh), Object.keys(window.dsh), document.referrer]
  })
  assert.deepEqual(status, [true, true, ['copy', 'draft', 'context'], ''])
  await frame.locator('input').fill('27')
  assert.equal(await frame.locator('output').innerText(), '54')
  await page.waitForFunction(() => JSON.parse(window.panelContext || '{}')?.minutes === 27)
  await page.evaluate(() => window.postMessage({ kind: 'copy', text: 'forged' }, '*'))
  await page.waitForTimeout(50)
  assert.deepEqual(await page.evaluate(() => window.requests), [])
  console.log('OK inline handler, no requests on load or from window messages')
})

await replay(['```html',
  '<input type=password value="secret"><input data-iui-private type=range name="secret">',
  '<button aria-pressed="false" onclick="this.setAttribute(&quot;aria-pressed&quot;,&quot;true&quot;);this.nextElementSibling.textContent=42">Run</button><output></output>',
  '<script>dsh.context({tag:"demo"})</script>', '```'].join('\n'), async ({ page, frame }) => {
  await frame.locator('button').click()
  await page.waitForFunction(() => JSON.parse(window.panelContext || '{}')?.最近操作?.[0]?.反馈 === '42')
  const raw = await page.evaluate(() => window.panelContext)
  assert.doesNotMatch(raw, /secret/)
  assert.equal(JSON.parse(raw).tag, 'demo')
  assert.deepEqual(JSON.parse(raw).当前选中或展开, ['Run'])
})

const example = readFileSync(new URL('examples/optics.html', import.meta.url), 'utf8')
for (const width of [320, 720]) {
  await replay(['```html', example, '```'].join('\n'), async ({ page, frame }) => {
    const slider = frame.locator('#angle')
    assert.equal(await slider.inputValue(), '38')
    assert.equal(await frame.locator('body').evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    const dot = await frame.locator('#source').boundingBox()
    const svg = await frame.locator('svg').boundingBox()
    const from = { x: dot.x + dot.width / 2, y: dot.y + dot.height / 2 }
    const to = { x: svg.x + svg.width / 2 - 70, y: svg.y + svg.height - 34 - 70 }
    if (width === 320) {
      const client = await page.context().newCDPSession(page)
      await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
      const touch = (type, ...touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints })
      await touch('touchStart', from)
      for (let i = 1; i <= 6; i++) {
        await touch('touchMove', { x: from.x + (to.x - from.x) * i / 6, y: from.y + (to.y - from.y) * i / 6 })
      }
      await touch('touchEnd')
      await client.detach()
    } else {
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(to.x, to.y, { steps: 5 })
      await page.mouse.up()
    }
    assert.equal(await slider.inputValue(), '45')
    await frame.locator('#guides').uncheck()
    assert.equal(await frame.locator('#construction').isVisible(), false)
    await slider.fill('62')
    assert.equal(await frame.locator('#reflection').innerText(), '62°')
    await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
    await frame.locator('body').evaluate(el => new Promise(resolve => {
      const check = () => getComputedStyle(el).colorScheme === 'dark' ? resolve(true) : requestAnimationFrame(check)
      check()
    }))
    assert.equal(await slider.inputValue(), '62')
    assert.equal(await frame.locator('#guides').isChecked(), false)
    await frame.locator('#copy').click()
    await page.waitForFunction(() => window.requests.some(r => r.kind === 'copy'))
    assert.deepEqual(await page.evaluate(() => window.requests.filter(r => r.kind === 'copy')), [{ kind: 'copy', text: '镜面反射时，入射角与反射角均为 62°（相对法线）。' }])
    await frame.locator('#reset').click()
    assert.equal(await slider.inputValue(), '38')
    assert.equal(await frame.locator('#guides').isChecked(), true)
    await page.evaluate(() => window.stopSample())
    assert.equal(await page.locator('iframe').count(), 0)
    console.log('OK', width, 'drag, toggle, slider, theme, copy request, reset, stop')
  }, { width })
}

const nativeCard = [
  '```html',
  '<section class="mi-card mi-stack">',
  '<b><mi-icon name="music"></mi-icon> 音乐节 · 排期预演</b>',
  '<label>当前进度 <input type="range" value="60" oninput="this.nextElementSibling.value=this.value+\'%\'"><output>60%</output></label>',
  '<div class="mi-wrap"><select><option>摇滚舞台</option><option>电子舞台</option></select>',
  '<button class="mi-primary" onclick="this.firstChild.setAttribute(\'name\',\'pause\');this.lastChild.data=\'暂停\'"><mi-icon name="play"></mi-icon>播放</button>',
  '<button><i data-lucide="rotate-ccw"></i>重置</button></div></section>',
  '```',
].join('\n')
for (const dark of [false, true]) {
  await replay(nativeCard, async ({ frame }) => {
    const glyphs = frame.locator('svg[data-mi-glyph]')
    await glyphs.nth(2).waitFor()
    assert.equal(await glyphs.count(), 3)
    const slider = frame.locator('input[data-mi-range]')
    await slider.press('ArrowRight')
    assert.equal(await frame.locator('output').innerText(), '61%')
    assert.equal(await slider.evaluate(el => el.style.getPropertyValue('--mi-range-ratio')), '0.61')
    await slider.blur()
    const card = frame.locator('section')
    assert.ok(await card.evaluate(el => el.scrollWidth <= el.clientWidth))
    if (process.env.IUI_CONTROLS_DIR) await card.screenshot({ path: process.env.IUI_CONTROLS_DIR + (dark ? '/dark.png' : '/light.png') })
    const play = frame.locator('.mi-primary')
    const previous = await play.locator('svg').innerHTML()
    await play.click()
    const current = await play.locator('mi-icon[name=pause] svg').innerHTML()
    assert.notEqual(current, previous)
    assert.equal(await glyphs.count(), 3)
    console.log('OK Lucide static, data-lucide, dynamic, native range', dark ? 'dark' : 'light')
  }, { width: dark ? 320 : 415, dark })
}
