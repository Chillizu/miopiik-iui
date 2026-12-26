import test from 'node:test'
import assert from 'node:assert/strict'
import { dumpDom, findChromium, renderPage } from './harness.js'

test('HTML 展开后随内容增长并收起，保留原生状态与禁脚本沙箱', { skip: !findChromium() }, () => {
  const source = '<details><summary>显示答案</summary><p style="height:315px">B</p></details>'
  const run = `
    ;(async () => {
      const host = document.getElementById('root')
      const ui = plugin.factory(name => name === 'react' ? React : primitives)
      mountElement(ui.renderHtmlBlock(${JSON.stringify(source)}), host)
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
      const frame = host.querySelector('iframe')
      await wait(900)
      const summary = frame.contentDocument.querySelector('summary')
      const heights = [frame.clientHeight]
      summary.click()
      await wait(100)
      heights.push(frame.clientHeight)
      const open = summary.parentElement.open && frame.contentDocument.body.scrollHeight <= frame.clientHeight + 1
      summary.click()
      await wait(100)
      heights.push(frame.clientHeight)
      const same = summary === frame.contentDocument.querySelector('summary') && !summary.parentElement.open
      document.body.textContent = 'RESULT' + JSON.stringify({ heights, open, same, sandbox: frame.sandbox.value, failures })
    })().catch(err => { document.body.textContent = 'ERROR ' + String(err) })`
  const html = dumpDom(renderPage(run, { width: 320 }), 'html-toggle')
  const json = html.match(/RESULT(.*)<\/body>/u)?.[1]
  assert.ok(json, html.slice(-280))
  const { heights, open, same, sandbox, failures } = JSON.parse(json)
  assert.deepEqual(failures, [])
  assert.equal(sandbox, 'allow-same-origin')
  assert.ok(open && same)
  assert.equal(heights[0], heights[2])
  assert.ok(heights[1] >= 315 && heights[1] > heights[0])
})

test('HTML 在 DSH 换色和换字体后保留原生状态，作品配色独立，脚本不执行', { skip: !findChromium() }, () => {
  const source = '<header>试色</header><details><summary>展开</summary><button>默认</button><button style="background:#123456">自定</button></details><script>document.body.id="ran"</script>'
  const run = `
    ;(async () => {
      const host = document.getElementById('root')
      const ui = plugin.factory(name => name === 'react' ? React : primitives)
      document.documentElement.style.setProperty('--dsw-font-family', 'serif')
      document.body.style.cssText = '--dsw-alias-bg-base:#fff;--dsw-alias-label-primary:#111;--dsw-font-family:monospace'
      mountElement(ui.renderHtmlBlock(${JSON.stringify(source).replace(/<\/script/giu, '<\\/script')}), host)
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
      const frame = host.querySelector('iframe')
      await wait(700)
      const inner = frame.contentDocument
      const get = selector => inner.querySelector(selector)
      const style = selector => frame.contentWindow.getComputedStyle(get(selector))
      const details = get('details')
      const height = frame.clientHeight
      const scheme = style('html').colorScheme
      get('summary').click()
      document.body.setAttribute('data-ds-dark-theme', '')
      document.body.style.setProperty('--dsw-alias-bg-base', '#151515')
      document.body.style.setProperty('--dsw-alias-label-primary', '#eee')
      document.body.style.setProperty('--dsw-font-family', 'sans-serif')
      await wait(250)
      document.body.textContent = 'RESULT' + JSON.stringify({
        scheme, height, after: style('html').colorScheme, color: style('button').color,
        font: style('button').fontFamily, own: style('button + button').backgroundColor,
        same: frame.contentDocument === inner && details.open, ran: inner.body.id,
        border: getComputedStyle(frame).borderTopWidth, failures,
      })
    })().catch(err => { document.body.textContent = 'ERROR ' + String(err) })`
  const html = dumpDom(renderPage(run, { width: 320 }), 'html-theme')
  const json = html.match(/RESULT(.*)<\/body>/u)?.[1]
  assert.ok(json, html.slice(-270))
  const { height, ...result } = JSON.parse(json)
  assert.ok(height > 0 && height < 120)
  assert.deepEqual(result, {
    scheme: 'light', after: 'dark', color: 'rgb(238, 238, 238)', font: 'sans-serif',
    own: 'rgb(18, 52, 86)', same: true, ran: '', border: '0px', failures: [],
  })
})

test('HTML 和声明式正文、表格共享 DSH 字级，原生控件允许局部覆盖，宽表在内部滚动', { skip: !findChromium() }, () => {
  const source = [
    '<style>button.custom{background:#234567;border-radius:2px}p.art{font:12px/16px serif}</style>',
    '<p>正文</p><p class="art">独立字体</p><button class="mi-primary">确认</button> <button class="custom">自定</button>',
    '<table><thead><tr><th>标题</th><th>单位</th></tr></thead><tbody><tr><td>明细</td><td>分钟</td></tr></tbody></table>',
    '<table id="wide"><tr>' + '<td>周三</td>'.repeat(7) + '</tr></table>',
  ].join('')
  const markup = '<ui fallback="测试"><text>正文</text><table columns=\'["标题","单位"]\' rows=\'[["明细","分钟"]]\'/></ui>'
  const run = `
    ;(async () => {
      const ui = plugin.factory(name => name === 'react' ? React : primitives)
      ui.apply({effect(){},slots:{inject(){},register(){}}})
      const host = document.getElementById('root')
      const mount = element => {
        const el = document.createElement('div')
        host.appendChild(el)
        mountElement(element, el)
        return el
      }
      const rootStyle = document.documentElement.style
      rootStyle.cssText = '--dsw-font-family:serif;--dsw-font-markdown-base:18px/28px serif;--dsw-font-markdown-table:16px/25px serif;--dsw-font-markdown-table-head:500 16px/25px serif;--dsw-radius-md:13px;--dsw-alias-button-primary-fill:#123456;--dsw-alias-label-primary-foreground:#fefefe'
      const frame = mount(ui.renderHtmlBlock(${JSON.stringify(source)})).querySelector('iframe')
      const block = mount(ui.renderBlock(${JSON.stringify(markup)}))
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
      await wait(700)
      const inner = frame.contentDocument
      const read = (selector, doc=inner) => {
        const el = doc.querySelector(selector)
        if (!el) throw Error('missing ' + selector)
        return el.ownerDocument.defaultView.getComputedStyle(el)
      }
      const fonts = () => [read('p'), read('[data-iui-text]', block), read('td'), read('td', block), read('p.art')].map(s => s.fontSize + '/' + s.lineHeight)
      const primary = read('button')
      const own = read('button.custom')
      const wide = inner.getElementById('wide')
      const data = {
        fonts: fonts(), heads: [read('th').fontWeight, read('th', block).fontWeight],
        primary: [primary.color, primary.backgroundColor, primary.borderRadius], own: [own.backgroundColor, own.borderRadius],
        scroll: wide.scrollWidth > wide.clientWidth && inner.documentElement.scrollWidth <= frame.clientWidth,
      }
      rootStyle.setProperty('--dsw-font-markdown-base','15px/25px serif')
      await wait(220)
      document.body.textContent = 'RESULT' + JSON.stringify({ ...data, changed: fonts().slice(0,2), same: frame.contentDocument===inner, failures })
    })().catch(err => { document.body.textContent = 'ERROR ' + String(err) })`
  const html = dumpDom(renderPage(run, { width: 320 }), 'html-type-scale')
  const json = html.match(/RESULT(.*)<\/body>/u)?.[1]
  assert.ok(json, html.slice(-290))
  assert.deepEqual(JSON.parse(json), {
    fonts: ['18px/28px', '18px/28px', '16px/25px', '16px/25px', '12px/16px'],
    heads: ['500', '500'], primary: ['rgb(254, 254, 254)', 'rgb(18, 52, 86)', '13px'],
    own: ['rgb(35, 69, 103)', '2px'], scroll: true, changed: ['15px/25px', '15px/25px'], same: true, failures: [],
  })
})
