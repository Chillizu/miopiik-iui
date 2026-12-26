import assert from 'node:assert/strict'
import test from 'node:test'
import { dumpDom, findChromium, renderPage } from './harness.js'

const browser = { skip: !findChromium() }

function check(name, samples, probe) {
  const run = [
    ';(async () => {',
    'const ui = plugin.factory(key => key === "react" ? React : primitives)',
    'const host = document.getElementById("root")',
    'const frames = ' + JSON.stringify(samples).replace(/<\/script/giu, '<\\/script') + '.map(source => {',
    '  const target = document.createElement("div")',
    '  host.append(target)',
    '  mountElement(ui.renderHtmlBlock(source), target)',
    '  return target.querySelector("iframe")',
    '})',
    'await new Promise(resolve => setTimeout(resolve, 660))',
    'const result = await (' + String(probe) + ')(frames)',
    'document.body.textContent = "RESULT" + encodeURIComponent(JSON.stringify({ result, failures }))',
    '})().catch(error => {document.body.textContent="ERROR "+error})',
  ].join('\n')
  const html = dumpDom(renderPage(run, { width: 320 }), name)
  const json = html.match(/RESULT(.*)<\/body>/u)?.[1]
  assert.ok(json, html.slice(-360))
  const { result, failures } = JSON.parse(decodeURIComponent(json))
  assert.deepEqual(failures, [])
  return result
}

test('Fragments and complete HTML documents receive the host policy before authored styles', browser, () => {
  const result = check('html-policy-order', [
    '<!-- Example <head> --><p>片段</p>',
    '<!doctype html><html lang="zh"><head><title>样例</title><style>p{color:#123456}</style></head><body><p>文档</p></body></html>',
  ], frames => frames.map(frame => {
    const doc = frame.contentDocument
    const meta = doc.head.firstElementChild
    return [meta.httpEquiv, meta.content.includes("default-src 'none'"), doc.compatMode,
      doc.documentElement.lang, doc.title, doc.querySelector('p').textContent,
      !!doc.head.querySelector('style[data-miopiik-frame-preset]')]
  }))
  assert.deepEqual(result, [
    ['Content-Security-Policy', true, 'CSS1Compat', '', '', '片段', true],
    ['Content-Security-Policy', true, 'CSS1Compat', 'zh', '样例', '文档', true],
  ])
})

test('HTML mi-if 元素与条件属性共用布尔判断，输入变化和复位时只显示命中的分支', browser, () => {
  const sample = [
    '<input type="range" min="6" max="16" name="people" value="11">',
    '<mi-calc name="avg" expr="480 / $state.people + 18"></mi-calc>',
    '<mi-if expr="$state.avg &lt;= 60"><strong>达标</strong></mi-if>',
    '<mi-if expr="$state.avg > 60" style="display:flex">超出</mi-if>',
    '<span mi-if="$state.avg &lt;= 60">可订</span>',
    '<button type="reset">恢复</button>',
  ].join('')
  const malformed = '<mi-if>缺表达式</mi-if><mi-if expr="3">非布尔</mi-if>'
  const result = check('html-conditional-elements', [sample, malformed], ([frame, bad]) => {
    const doc = frame.contentDocument
    const visible = d => [...d.querySelectorAll('mi-if,[mi-if]')]
      .filter(el => d.defaultView.getComputedStyle(el).display !== 'none').map(el => el.textContent)
    const input = doc.querySelector('input')
    const before = visible(doc)
    input.value = '12'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    const after = visible(doc)
    doc.querySelector('button').click()
    return { before, after, reset: visible(doc), invalid: visible(bad.contentDocument),
      errors: [frame.dataset.iuiDegraded, bad.dataset.iuiDegraded] }
  })
  assert.deepEqual(result, { before: ['超出'], after: ['达标', '可订'], reset: ['超出'], invalid: [], errors: ['0', '2'] })
})

test('Plain HTML ranges fill from the native value and reset without any IUI bindings', browser, () => {
  const sample = [
    '<form><label>数量<input type="range" min="-2" max="2" value="1"><output>1</output></label>',
    '<input type="range" value="30" dir="rtl"><input type="range" min="5" max="5" disabled>',
    '<input type="range" style="appearance:none;height:7px">',
    '<input type="range" style="accent-color:orange"><input type="range" list="ticks">',
    '<input type="range" style="writing-mode:vertical-lr">',
    '<button type="reset">复位</button></form>',
  ].join('')
  const result = check('native-ranges', [sample], async ([frame]) => {
    const doc = frame.contentDocument
    const [slider, rtl, disabled, custom, tinted, ticks, vertical] = doc.querySelectorAll('input')
    const style = el => frame.contentWindow.getComputedStyle(el)
    const ratio = el => el.style.getPropertyValue('--mi-range-ratio')
    const initial = [slider, rtl, disabled].map(ratio)
    slider.value = '-2'
    slider.dispatchEvent(new Event('input', { bubbles: true }))
    const changed = ratio(slider)
    doc.querySelector('button').click()
    await new Promise(resolve => setTimeout(resolve, 40))
    return {
      initial, changed, reset: [slider.value, ratio(slider)],
      rtl: style(rtl).getPropertyValue('--mi-dir'), disabled: style(disabled).cursor,
      plain: [custom, tinted, ticks, vertical].every(el => !el.hasAttribute('data-mi-range')),
      height: style(custom).height, tint: style(tinted).accentColor,
      fits: doc.documentElement.scrollWidth <= frame.clientWidth, sandbox: frame.sandbox.value,
    }
  })
  assert.deepEqual(result, {
    initial: ['0.75', '0.3', '0'], changed: '0', reset: ['1', '0.75'],
    rtl: 'left', disabled: 'not-allowed', plain: true, height: '7px', tint: 'rgb(255, 165, 0)',
    fits: true, sandbox: 'allow-same-origin',
  })
})

test('Native range and mi-slider paint synchronously with local state and preserve authored styles', browser, () => {
  const sample = [
    '<style>button{border-radius:1px;transition:none} label.custom{display:grid}</style>',
    '<label class="custom">单价<input type="range" name="price" max="20" value="5"></label>',
    '<mi-slider name="cups" min="2" max="12" value="7" label="杯数"></mi-slider>',
    '<mi-value expr="$state.price * $state.cups"></mi-value><button type="reset">复位</button>',
  ].join('')
  const result = check('linked-ranges', [sample], ([frame]) => {
    const doc = frame.contentDocument
    const controls = [...doc.querySelectorAll('input')]
    const snapshot = () => [...controls.map(el => el.style.getPropertyValue('--mi-range-ratio')), doc.querySelector('mi-value').textContent]
    const initial = snapshot()
    for (const el of controls) {
      el.value = el.max
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const end = snapshot()
    const button = doc.querySelector('button')
    button.click()
    const css = frame.contentWindow.getComputedStyle(button)
    return { initial, end, reset: snapshot(), style: [css.borderRadius, css.transitionDuration, getComputedStyle(doc.querySelector('label')).display] }
  })
  const initial = ['0.25', '0.5', '35']
  assert.deepEqual(result, { initial, end: ['1', '1', '240'], reset: initial, style: ['1px', '0s', 'grid'] })
})

test('HTML uses named native inputs, forward calculations, conditional content and a per-frame reset', browser, () => {
  const sample = [
    '<mi-calc name="sum" expr="$state.subtotal * $state.factor"></mi-calc>',
    '<mi-calc name="subtotal" expr="$state.price + $state.count"></mi-calc>',
    '<mi-slider name="price" value="2" label="单价" max="8"></mi-slider>',
    '<input type="number" name="count" value="3">',
    '<select name="factor"><option value="0.5">一半</option><option value="1">全部</option></select>',
    '<input type="checkbox" name="show"><input type="text" name="note" value="名字">',
    '<input type="radio" name="phase" value="full" checked><input type="radio" name="phase" value="new">',
    '<mi-value expr="$state.sum"></mi-value><mi-value expr="$state.phase"></mi-value>',
    '<p mi-if="$state.show" style="display:flex"><mi-value expr="$state.note"></mi-value></p>',
    '<button type="reset">复位</button>',
  ].join('')
  const data = check('html-inputs', [sample, sample], ([a, b]) => {
    const doc = a.contentDocument
    const get = s => doc.querySelector(s)
    const values = frame => [...frame.contentDocument.querySelectorAll('mi-value')].map(el => el.textContent)
    const set = (name, value) => {
      const el = get('[name=' + name + ']:is(input,select)')
      el.value = value
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
    const hidden = () => a.contentWindow.getComputedStyle(get('p')).display === 'none'
    const before = [values(a), hidden()]
    set('price', '6')
    set('count', '4')
    set('factor', '1')
    set('note', '<b>text</b>')
    get('[type=checkbox]').click()
    get('[value=new]').click()
    const changed = [values(a), hidden(), !!get('b'), values(b)]
    get('button').click()
    return { before, changed, reset: [values(a), hidden()], count: get('[name=count]').value,
      label: get('mi-slider label').textContent, errors: a.dataset.iuiDegraded, sandbox: a.sandbox.value }
  })
  const original = ['2.5', 'full', '名字']
  assert.deepEqual(data, {
    before: [original, true], changed: [['10', 'new', '<b>text</b>'], false, false, original],
    reset: [original, true], count: '3', label: '单价', errors: '0', sandbox: 'allow-same-origin',
  })
})

test('SVG input links only geometry and visibility to the same local state as text', browser, () => {
  const sample = [
    '<svg viewBox="0 0 100 50" style="width:100%">',
    '<circle mi-drag="sun" cx="95" cy="10" r="8"/>',
    '<ellipse mi-cx="$state.x" mi-rx="$state.x / 2" mi-ry="2" mi-if="$state.x &lt; 100"/>',
    '<rect mi-y="$state.x / 5" mi-height="50 - $state.x / 5" mi-width="10" mi-fill="4" mi-onclick="5"/>',
    '<line mi-x1="0" mi-y1="1" mi-x2="$state.x" mi-y2="at($state.sun,1)"/>',
    '<use mi-href="1"/>',
    '</svg>',
    '<mi-value expr="$state.x"></mi-value><mi-calc name="x" expr="at($state.sun,0)"></mi-calc>',
    '<button type="reset">回到开始</button>',
  ].join('')
  const result = check('html-drag', [sample], ([frame]) => {
    const doc = frame.contentDocument
    const get = key => doc.querySelector(key)
    const snapshot = () => [
      get('mi-value').textContent, get('circle').getAttribute('cx'), get('ellipse').getAttribute('rx'),
      get('rect').getAttribute('height'), get('line').getAttribute('x2'),
      frame.contentWindow.getComputedStyle(get('ellipse')).display === 'none',
    ]
    const before = snapshot()
    get('circle').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true }))
    const after = snapshot()
    get('button').click()
    return { before, after, restored: snapshot(), errors: frame.dataset.iuiDegraded,
      unrelated: [get('use').getAttribute('href'), get('rect').getAttribute('onclick'), get('rect').getAttribute('fill')] }
  })
  const before = ['95', '95', '47.5', '31', '95', false]
  assert.deepEqual(result, {
    before, after: ['100', '100', '50', '30', '100', true], restored: before,
    errors: '0', unrelated: [null, null, null],
  })
})

test('Implicit SVG coordinates stay within a single drawing and never guess between handles', browser, () => {
  const sample = [
    '<svg viewBox="0 0 80 40"><mask><circle mi-cx="at(0)" mi-cy="at(1)"/></mask><circle mi-drag="lamp" cx="20" cy="10"/></svg>',
    '<svg viewBox="0 0 80 40"><circle mi-drag="second" cx="50" cy="16"/><rect mi-x="at(0)"/></svg>',
    '<svg viewBox="0 0 80 40"><circle mi-drag="a" cx="2"/><circle mi-drag="b" cx="8"/><rect x="9" mi-x="at(0)" mi-y="at($state.b,0)"/></svg>',
    '<svg viewBox="0 0 80 40"><rect x="7" mi-x="at(0)"/></svg>',
    '<mi-value expr="at(0)">未知</mi-value><button type="reset">恢复</button>',
  ].join('')
  const result = check('local-coordinates', [sample], ([frame]) => {
    const doc = frame.contentDocument
    const q = selector => doc.querySelector(selector)
    const snapshot = () => [q('mask circle').getAttribute('cx'), q('mask circle').getAttribute('cy'),
      ...Array.from(doc.querySelectorAll('rect'), el => el.getAttribute('x'))]
    const initial = snapshot()
    q('[mi-drag=lamp]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    const moved = snapshot()
    q('button').click()
    return { initial, moved, reset: snapshot(), explicit: q('rect[mi-y]').getAttribute('y'),
      text: q('mi-value').textContent, errors: frame.dataset.iuiDegraded }
  })
  const initial = ['20', '10', '50', '9', '7']
  assert.deepEqual(result, { initial, moved: ['19', '10', '50', '9', '7'], reset: initial, explicit: '8', text: '未知', errors: '3' })
})

test('A failed binding, malformed expression or over-budget fragment cannot erase siblings or enable scripts', browser, () => {
  const sample = [
    '<strong>正文</strong><input name="x" type="range" value="4">',
    '<mi-calc name="x" expr="1"></mi-calc><mi-value expr="$state.x + 2"></mi-value>',
    '<mi-calc name="constructor" expr="1"></mi-calc>',
    '<mi-value expr="window.open(1)">保留</mi-value>',
    '<mi-value expr="$state.missing"></mi-value>',
    '<mi-chart kind="bad" series="[]">图表回退</mi-chart>',
    '<script>document.body.id="ran"</script>',
  ].join('')
  const budget = '<p>保留主体</p>' + '<mi-value expr="1"></mi-value>'.repeat(121)
  const result = check('html-invalid', [sample, budget], ([a, b]) => ({
    ran: a.contentDocument.body.id,
    text: a.contentDocument.querySelector('strong').textContent,
    values: [...a.contentDocument.querySelectorAll('mi-value')].map(el => el.textContent),
    fallback: a.contentDocument.querySelector('mi-chart').textContent,
    issues: JSON.parse(a.dataset.iuiDiagnostics),
    budget: JSON.parse(b.dataset.iuiDiagnostics),
    retained: b.contentDocument.body.innerText.trim(),
  }))
  assert.equal(result.ran, '')
  assert.equal(result.text, '正文')
  assert.deepEqual(result.values, ['6', '保留', '—'])
  assert.equal(result.fallback, '图表回退')
  assert.ok(result.issues.length >= 3)
  assert.match(result.budget.join(' '), /120/u)
  assert.equal(result.retained, '保留主体')
})
