/**
 * MIO-62 响应式画廊回归（真实 Chromium）。
 *
 * 用 test/browser/harness.js 把现有画廊样本 zone1–zone5 与 zone7 响应式压力样本
 * 挂进 360 / 420 / 1280 三种宽度的宿主里，测量真实几何：
 *  - grid / row 的计算列数（桌面保留声明列数，窄容器折叠到 <=2）；
 *  - 页面与宿主都不出现横向溢出；
 *  - 跨列卡片在窄容器中整行铺满且不产生隐式列；
 *  - 长标题 / 长指标 / 长单元格换行；
 *  - 表格保留 table/thead/th[scope] 语义，滚动容器可聚焦、可键盘滚动，并按真实测量
 *    切换 data-iui-table-overflow 与可见提示。
 *
 * 没有 Chromium 时干净跳过（可用 CHROMIUM_PATH / MIOPIIK_CHROMIUM 指定）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { validateAst } from '../../shared/iui-ast.js'
import { parseMiopiikMl } from '../../shared/miopiik-ml.js'
import { dumpDom, findChromium, renderPage, root } from './harness.js'

const FIXTURES = ['zone1-base', 'zone2-data', 'zone3-interactive', 'zone4-controls', 'zone5-diagram', 'zone7-responsive']
const WIDTHS = [360, 420, 1280]
/** 页面窗口比最大宿主更宽：host 溢出与页面溢出可以分开断言。 */
const PAGE_WIDTH = 1360

const readFixture = (name) => readFileSync(join(root, 'test', 'fixtures', 'gallery', `${name}.iui`), 'utf8')

test('画廊样本（含 zone7）解析与校验零降级', () => {
  for (const name of FIXTURES) {
    const parsed = parseMiopiikMl(readFixture(name))
    assert.equal(parsed.ok, true, `${name} 解析失败：${parsed.errors?.join('；')}`)
    assert.deepEqual(parsed.degraded, [], `${name} 解析阶段仍有降级：${parsed.degraded.join('；')}`)
    const checked = validateAst(parsed.doc)
    assert.equal(checked.ok, true, `${name} 校验失败：${checked.errors?.join('；')}`)
    assert.equal(checked.degraded, 0, `${name} AST 阶段不应再有降级`)
  }
})

/** 页面内探测脚本：挂载 → 测量 → 写回 data-probe-* 属性（供 Node 端断言与报告）。 */
function buildProbeRun() {
  const fixtures = FIXTURES.map((name) => ({ name, source: readFixture(name) }))
  return `
    document.body.style.margin = '0'
    document.getElementById('root').style.width = '100%'
    const module = plugin.factory((name) => {
      if (name === 'react') return React
      if (name === '@deepseek-ai/dsh-client-ui-primitives/client') return primitives
      throw new Error('unexpected module ' + name)
    })
    module.apply({ effect() {}, slots: { inject(name, callback) { callback() }, register() {} } })
    const embeds = { renderBlock: module.renderBlock }
    const fixtures = ${JSON.stringify(fixtures)}
    const widths = ${JSON.stringify(WIDTHS)}
    const stage = document.createElement('div')
    stage.style.display = 'block'
    document.getElementById('root').appendChild(stage)
    const hosts = []
    for (const fixture of fixtures) for (const width of widths) {
      const host = document.createElement('div')
      host.style.width = width + 'px'
      host.style.maxWidth = 'none'
      host.setAttribute('data-zone', fixture.name)
      host.setAttribute('data-width', String(width))
      stage.appendChild(host)
      hosts.push({ host, zone: fixture.name, width })
      mountElement(embeds.renderBlock(fixture.source), host)
    }
    const countColumns = (el) => getComputedStyle(el).gridTemplateColumns.trim().split(/\\s+/u).filter(Boolean).length
    const rectOf = (el) => el.getBoundingClientRect()
    ;(async () => {
      try {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      await wait(400)
      for (const entry of hosts) {
        const { host, zone, width } = entry
        const failures = []
        const hostRect = rectOf(host)
        const output = host.querySelector('[data-iui-output="ok"]')
        if (output === null) failures.push('output-missing')
        if (host.scrollWidth > host.clientWidth + 1) failures.push('host-overflow:' + host.scrollWidth + '/' + host.clientWidth)
        const grid = host.querySelector('[data-iui-container="grid"]')
        const row = host.querySelector('[data-iui-container="row"]')
        const gridInfo = grid === null ? 'none' : countColumns(grid) + '/' + grid.getAttribute('data-iui-grid-cols')
        const rowInfo = row === null ? 'none' : countColumns(row) + '/' + row.getAttribute('data-iui-grid-cols')
        // 跨列卡片：窄容器整行铺满；宽屏保持声明的跨列。
        const rootWidth = output === null ? host.clientWidth : output.clientWidth
        const spanCards = [...host.querySelectorAll('[data-iui-card-span]')]
        const declaredGrid = grid === null ? 1 : Math.max(1, Number(grid.getAttribute('data-iui-grid-cols')) || 1)
        const spanOk = spanCards.every((card) => {
          const spanWidth = rectOf(card).width
          const gridWidth = grid === null ? host.clientWidth : grid.clientWidth
          return rootWidth <= 560 ? spanWidth >= gridWidth - 2 : spanWidth >= (gridWidth / declaredGrid) * 1.4
        })
        if (!spanOk) failures.push('span')
        // 长标题 / 长指标：卡片与指标自身也不得横向溢出。
        const cardOverflow = [...host.querySelectorAll('[data-iui-container="card"]')].some((card) => card.scrollWidth > card.clientWidth + 1)
        if (cardOverflow) failures.push('card-overflow')
        const metricOverflow = [...host.querySelectorAll('[data-iui-metric]')].some((metric) => rectOf(metric).right > hostRect.right + 1)
        if (metricOverflow) failures.push('metric-overflow')
        // 控件在 360 / 420 可换行且保持可见：全部落在宿主内、高度不低于控件基线。
        // 开关是图形控件，细指针下比文本按钮矮（22px），粗指针媒体查询会把它放大到 36px。
        const controls = [...host.querySelectorAll('.miopiik-ctl, [data-iui-input] input, [data-iui-slider] input')]
        const controlOk = controls.every((control) => {
          const rect = rectOf(control)
          const minHeight = control.classList.contains('miopiik-switch') ? 20 : 28
          return rect.width > 0 && rect.height > 0
            && rect.right <= hostRect.right + 1 && rect.left >= hostRect.left - 1
            && rect.height >= minHeight
        })
        if (!controlOk) failures.push('controls')
        // 表格：真实溢出测量 + 键盘滚动 + 语义。
        const tables = [...host.querySelectorAll('[data-iui-table]')].map((wrapper) => {
          const overflow = wrapper.getAttribute('data-iui-table-overflow') === '1'
          const hint = wrapper.querySelector('.miopiik-table-hint')
          const hintVisible = hint !== null && getComputedStyle(hint).display !== 'none'
          const before = wrapper.scrollLeft
          if (overflow) {
            wrapper.focus()
            wrapper.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
          }
          const after = wrapper.scrollLeft
          const table = wrapper.querySelector('table')
          return {
            overflow,
            hintVisible,
            tabIndex: wrapper.tabIndex,
            clientWidth: wrapper.clientWidth,
            scrollWidth: wrapper.scrollWidth,
            before,
            after,
            semantics: table !== null
              && wrapper.querySelector('thead') !== null
              && wrapper.querySelectorAll('tbody tr').length > 0
              && wrapper.querySelectorAll('th[scope="col"]').length > 0,
          }
        })
        for (const table of tables) {
          if (table.scrollWidth > table.clientWidth + 1 && !table.overflow) failures.push('table-flag-missing')
          if (table.overflow && !table.hintVisible) failures.push('table-hint-missing')
          if (table.overflow && table.after <= table.before) failures.push('table-keyboard:' + table.before + '->' + table.after)
          if (!table.semantics) failures.push('table-semantics')
          if (table.tabIndex !== 0) failures.push('table-tabindex')
        }
        const tableInfo = tables.length === 0 ? 'none' : tables.map((table) =>
          [table.overflow ? 1 : 0, table.scrollWidth, table.clientWidth, table.tabIndex, table.before, table.after].join(':')).join('+')
        const value = failures.length > 0
          ? 'failed|' + failures.join(';')
          : ['ok', 'grid=' + gridInfo, 'row=' + rowInfo, 'table=' + tableInfo, 'page=' + document.documentElement.scrollWidth + '/' + document.documentElement.clientWidth].join('|')
        host.setAttribute('data-probe-' + zone + '-' + width, value)
      }
      document.body.setAttribute('data-probe-page', document.documentElement.scrollWidth + '/' + document.documentElement.clientWidth)
      } catch (error) {
        document.body.setAttribute('data-probe-error', String((error && error.stack) || error).replace(/"/gu, "'").slice(0, 900))
      }
    })()
  `
}

test('画廊样本在 360 / 420 / 1280 真实 Chromium 中折叠、换行并保留表格语义', (t) => {
  const chromium = findChromium()
  if (chromium === null) {
    t.skip('未找到 Chromium（可用 CHROMIUM_PATH / MIOPIIK_CHROMIUM 指定）：跳过真实浏览器响应式检查')
    return
  }
  let html
  try {
    html = dumpDom(renderPage(buildProbeRun(), { width: PAGE_WIDTH }), 'responsive-gallery', { width: PAGE_WIDTH })
  } catch (error) {
    t.skip(`Chromium 不可用（${error.code ?? error.message}）：跳过真实浏览器响应式检查`)
    return
  }

  // 任一宿主出现失败原因都是回归。
  assert.doesNotMatch(html, /data-probe-[a-z0-9-]+="failed/u, '宿主探针报告了失败')
  const measured = {}
  for (const name of FIXTURES) {
    for (const width of WIDTHS) {
      const match = html.match(new RegExp('data-probe-' + name + '-' + width + '="([^"]*)"', 'u'))
      assert.ok(match !== null, `${name} @ ${width}px 缺少探针结果`)
      assert.match(match[1], /^ok\|/u, `${name} @ ${width}px 未通过：${match[1]}`)
      measured[`${name}@${width}`] = match[1]
    }
  }
  const page = html.match(/data-probe-page="([^"]*)"/u)
  assert.ok(page !== null, '缺少页面级溢出读数')
  const [pageScroll, pageClient] = page[1].split('/').map(Number)
  assert.ok(pageScroll <= pageClient + 1, `页面出现横向溢出：${page[1]}`)

  const field = (value, key) => {
    const match = value.match(new RegExp(key + '=([^|"]*)', 'u'))
    return match === null ? null : match[1]
  }
  const columns = (value, key) => {
    const raw = field(value, key)
    return raw === null || raw === 'none' ? null : raw.split('/').map(Number)
  }

  // 声明的 3 列网格：桌面 3 列，360 / 420 折叠到 <=2 列。
  const zone2Desktop = measured['zone2-data@1280']
  assert.deepEqual(columns(zone2Desktop, 'grid'), [3, 3], 'zone2 三列网格在 1280 应保留 3 列')
  for (const width of [360, 420]) {
    const [computed, declared] = columns(measured[`zone2-data@${width}`], 'grid')
    assert.equal(declared, 3, `zone2 @ ${width}px 应保留声明列数 3`)
    assert.ok(computed <= 2, `zone2 @ ${width}px 应折叠到 <=2 列，实际 ${computed}`)
  }
  // 非自适应 row（4 个指标）：桌面 4 列，窄屏折叠。
  assert.deepEqual(columns(measured['zone2-data@1280'], 'row'), [4, 4], 'zone2 四指标 row 在 1280 应为 4 列')
  for (const width of [360, 420]) {
    assert.ok(columns(measured[`zone2-data@${width}`], 'row')[0] <= 2, `zone2 @ ${width}px 的 row 应折叠到 <=2 列`)
  }
  // zone7 自带的 4 列网格：桌面 4 列，窄屏 2 列。
  assert.deepEqual(columns(measured['zone7-responsive@1280'], 'grid'), [4, 4], 'zone7 四列网格在 1280 应保留 4 列')
  for (const width of [360, 420]) {
    assert.ok(columns(measured[`zone7-responsive@${width}`], 'grid')[0] <= 2, `zone7 @ ${width}px 应折叠到 <=2 列`)
  }
  // zone1 图标行 / zone3 三指标行同样按声明列数折叠。
  assert.deepEqual(columns(measured['zone1-base@1280'], 'row'), [5, 5], 'zone1 图标 row 桌面应保留 5 列')
  assert.ok(columns(measured['zone1-base@360'], 'row')[0] <= 2, 'zone1 图标 row 在 360 应折叠')
  assert.deepEqual(columns(measured['zone3-interactive@1280'], 'row'), [3, 3], 'zone3 指标 row 桌面应保留 3 列')
  assert.ok(columns(measured['zone3-interactive@360'], 'row')[0] <= 2, 'zone3 指标 row 在 360 应折叠')

  // 宽表在 360 必须真实溢出：flag=1、scrollWidth > clientWidth、焦点可用、方向键改变 scrollLeft、提示可见。
  const narrowTable = field(measured['zone7-responsive@360'], 'table')
  assert.ok(narrowTable !== null && narrowTable !== 'none', 'zone7 @ 360px 应有表格')
  const [narrowFlag, narrowScrollWidth, narrowClientWidth, narrowTab, narrowBefore, narrowAfter] = narrowTable.split('+')[0].split(':').map(Number)
  assert.equal(narrowFlag, 1, 'zone7 宽表在 360px 应标记 data-iui-table-overflow=1')
  assert.ok(narrowScrollWidth > narrowClientWidth, `zone7 宽表在 360px 应可横向滚动：${narrowScrollWidth}/${narrowClientWidth}`)
  assert.equal(narrowTab, 0, '表格滚动容器应 tabIndex=0')
  assert.equal(narrowBefore, 0, '表格初始 scrollLeft 应为 0')
  assert.ok(narrowAfter > 0, `方向键应改变表格 scrollLeft：${narrowBefore} -> ${narrowAfter}`)

  // 表格语义与滚动可发现性标记在真实 DOM 中保留。
  assert.match(html, /<table[^>]*>/u, '应渲染真实 table 元素')
  assert.match(html, /<thead>/u, '表格应保留 thead')
  assert.match(html, /scope="col"/u, '表头应保留 scope=col')
  assert.match(html, /data-iui-table-overflow="1"/u, '溢出表格应带真实溢出标记')
  assert.match(html, /tabindex="0"/u, '表格滚动容器应可聚焦')
  assert.match(html, /miopiik-table-scroll:focus-visible/u, '样式表应包含表格滚动容器的可见焦点环')
  assert.match(html, /container-type:\s*inline-size/u, '样式表应把 IUI 输出根设为容器查询上下文')

  // 把真实测量值写进测试输出，便于报告引用。
  console.log('responsive measurements', JSON.stringify(measured, null, 2))
})
