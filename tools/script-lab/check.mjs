// Extra Linux integration check, independent of the portable node --test suite.
import assert from 'node:assert/strict'
import { replay } from './replay.mjs'

const fixture = [
  '```iui-js',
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
