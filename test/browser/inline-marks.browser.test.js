import test from 'node:test'
import assert from 'node:assert/strict'
import { dumpDom, findChromium, renderPage } from './harness.js'

const browser = { skip: !findChromium() }

function check(name, probe) {
  const run = `
    ;(async () => {
      const ui = plugin.factory(key => key === 'react' ? React : primitives)
      const start = () => {
        const effects = []
        ui.apply({ slots: { inject() {} }, effect(fn) { effects.push(fn()) } })
        return () => effects.reverse().forEach(stop => stop?.())
      }
      const wait = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms))
      const result = await (${String(probe)})(ui, start, document.getElementById('root'), wait)
      document.body.textContent = 'RESULT' + encodeURIComponent(JSON.stringify({ result, failures }))
    })().catch(err => { document.body.textContent = 'ERROR ' + err })`
  const html = dumpDom(renderPage(run, { width: 290 }), name)
  const result = html.match(/RESULT(.*)<\/body>/u)?.[1]
  assert.ok(result, html.slice(-350))
  const data = JSON.parse(decodeURIComponent(result))
  assert.deepEqual(data.failures, [])
  return data.result
}

test('原生聊天正文只装饰助手文字，保留 Markdown、复制文本与宿主节点，禁用与卸载可还原', browser, () => {
  const result = check('inline-host', async (ui, start, host, wait) => {
    host.innerHTML = '<div data-chat-flow-kind="assistant-step"><div data-text-interaction-source>' +
      '<p></p><p><a href="#test"></a><code></code><button></button><strong></strong></p>' +
      '<pre><code></code></pre><ul><li></li></ul><table><tr><td></td></tr></table></div>' +
      '<div data-variant="think"><div data-text-interaction-source><p></p></div></div></div>' +
      '<div data-chat-flow-kind="user"><div data-text-interaction-source><p></p></div></div>'
    const p = host.querySelector('p')
    p.append('登录', '<mi-tag shape=“pill” tone=“success”>', '已上线', '</mi-tag>', '。', '<mi-icon name="clock" label="时间">三点</mi-icon>', '见')
    const original = [...p.childNodes]
    const code = '<mark>保留</mark>'
    for (const el of host.querySelectorAll('a,code,button,strong,li,td,[data-variant] p,[data-chat-flow-kind=user] p')) el.textContent = code
    const raw = host.textContent
    localStorage.setItem('miopiik.markdownEmbeds', '0')
    const off = start()
    await wait()
    const disabled = host.textContent === raw
    off()
    localStorage.setItem('miopiik.markdownEmbeds', '1')
    const stop = start()
    await wait()
    const range = document.createRange()
    range.selectNodeContents(p)
    const selection = getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    const copied = selection.toString()
    selection.removeAllRanges()
    const count = host.querySelectorAll('[data-mi-inline]').length
    const hidden = host.querySelectorAll(':is(code,button,a,[data-variant],[data-chat-flow-kind=user]) [data-mi-inline]').length
    const label = p.querySelector('[role=img]').getAttribute('aria-label')
    const tag = p.querySelector('[data-mi-inline=tag]')
    const shape = getComputedStyle(tag).borderRadius
    const font = parseFloat(getComputedStyle(tag).fontSize)
    p.style.fontSize = '22px'
    const grows = parseFloat(getComputedStyle(tag).fontSize) > font
    stop()
    return { disabled, copied, count, hidden, label, shape, grows, restored: host.textContent === raw &&
      original.every((el, i) => p.childNodes[i] === el) && !host.querySelector('[data-mi-inline-run]') }
  })
  assert.deepEqual(result, { disabled: true, copied: '登录已上线。三点见', count: 5, hidden: 0, label: '时间', shape: '999px', grows: true, restored: true })
})

test('流式片段闭合后显示，更新、结算、切换会话和虚拟列表重挂不会重复或复活过时文字', browser, () => {
  const result = check('inline-stream', async (ui, start, host, wait) => {
    const stop = start()
    host.innerHTML = '<div data-chat-flow-kind="assistant-step"><div data-slot="conversation.chat.node"><div data-streaming="true"><div><div><p></p></div></div></div></div></div>'
    const p = host.querySelector('p')
    const text = document.createTextNode('进度 <mi-meter value="65">')
    p.append(text)
    await wait()
    const readings = []
    const read = () => readings.push([p.querySelectorAll('[data-mi-inline]').length, p.textContent])
    read()
    text.data = '进度 <mi-meter value="65"></mi-meter> 65%'
    await wait()
    read()
    text.data = '进度 <mi-meter value="80"></mi-meter>'
    await wait()
    read()
    host.querySelector('[data-streaming]').removeAttribute('data-streaming')
    p.parentElement.setAttribute('data-text-interaction-source', '')
    await wait()
    read()
    const row = host.firstChild
    row.remove()
    await wait()
    read()
    host.append(row)
    await wait()
    read()
    p.textContent = '已替换'
    await wait()
    stop()
    read()
    return readings
  })
  assert.deepEqual(result, [
    [0, '进度 '], [1, '进度  65%'], [1, '进度 80%'], [1, '进度 80%'],
    [0, '进度 <mi-meter value="80"></mi-meter>'], [1, '进度 80%'], [0, '已替换'],
  ])
})

test('同一写法在 HTML 与 Markdown 中共用排版，局部样式可覆盖，恶意属性不进入宿主', browser, () => {
  const result = check('inline-frame', async (ui, start, host, wait) => {
    const stop = start()
    document.body.style.cssText = '--dsw-alias-bg-base:#fff;--dsw-alias-label-primary:#111;--dsw-alias-state-success-primary:#22c55e'
    const sample = '<mi-tag tone="success" shape="box">联调</mi-tag><mark>重点</mark>' +
      '<mi-icon name="clock"></mi-icon><mi-number>13</mi-number><mi-meter value="65"></mi-meter>'
    const bad = '<mi-tag style="display:none">原文</mi-tag><mi-icon name="clock" onload="bad()"/>'
    host.innerHTML = '<div data-chat-flow-kind="assistant-step"><div data-text-interaction-source><p></p></div></div>'
    const p = host.querySelector('p')
    p.textContent = sample + bad
    const container = document.createElement('div')
    host.append(container)
    mountElement(ui.renderHtmlBlock('<p>' + sample + '</p><mi-tag style="color:#123456">自定</mi-tag>'), container)
    await wait(700)
    const frame = container.querySelector('iframe')
    const doc = frame.contentDocument
    const read = el => [...el.querySelectorAll('[data-mi-inline]')].map(x => x.dataset.miInline)
    const ink = el => el.ownerDocument.defaultView.getComputedStyle(el).color
    const first = d => d.querySelector('[data-mi-inline=tag]')
    const color = ink(first(doc))
    const same = ink(first(p)) === color
    document.body.style.setProperty('--dsw-alias-label-primary', '#eee')
    document.body.setAttribute('data-ds-dark-theme', '')
    await wait(180)
    return {
      chat: read(p), frame: read(doc.querySelector('p')), markup: p.textContent.endsWith(bad),
      unsafe: !!p.querySelector('[onload],[onclick],mi-icon,mi-tag'), custom: ink(doc.querySelector('mi-tag:last-child')),
      same, adapts: color !== ink(first(doc)) && ink(first(doc)) === ink(first(p)),
      sandbox: frame.sandbox.value, svg: doc.querySelectorAll('mi-icon svg path').length,
      lucide: [p, doc].every(root => root.querySelector('svg[data-mi-glyph]')?.getAttribute('viewBox') === '0 0 24 24'),
      fits: p.scrollWidth <= p.clientWidth && doc.documentElement.scrollWidth <= frame.clientWidth,
    }
  })
  const kinds = ['tag', 'mark', 'icon', 'number', 'meter']
  assert.deepEqual(result, { chat: kinds, frame: kinds, markup: true, unsafe: false, custom: 'rgb(18, 52, 86)',
    same: true, adapts: true, sandbox: 'allow-same-origin', svg: 1, lucide: true, fits: true })
})
