#!/usr/bin/env node
/**
 * MIO-62 本地真实浏览器 E2E：响应式画廊（360 / 420 / 1280 + 触摸）。
 *
 * 用 test/browser/harness.js 的 renderPage 生成页面（client.js 由 tools/build.mjs 生成，
 * 因此本脚本要在 build 之后运行），再用 tools/dev-env.mjs 从 DSH profile 载入 Playwright、
 * 以本地 /usr/bin/chromium 启动真实浏览器。
 *
 * 只加载 file:// 静态页面，不读取、复用或改动在线 DSH 服务的登录态与在线 profile。
 *
 * 验证内容：
 *  - 每个视口页面无横向溢出；
 *  - grid 计算列数（1280 保留声明列，360 / 420 折叠到 <=2）；
 *  - 真实键盘：Tab 聚焦表格滚动容器 → :focus-visible 焦点环 → ArrowRight 改变 scrollLeft →
 *    End 到底 / Home 回到 0；
 *  - 触摸（hasTouch + isMobile）：点分段选项改变 aria-pressed 与绑定指标文本，
 *    点开关翻转 aria-checked 与 data-iui-toggle，并检查粗指针目标尺寸 >= 36px。
 *
 * 退出码非 0 表示存在失败；标准输出打印全部实测值 JSON。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { CHROMIUM, loadPlaywright } from './dev-env.mjs'
import { folder, renderPage, root } from '../test/browser/harness.js'

const FIXTURES = ['zone1-base', 'zone2-data', 'zone3-interactive', 'zone4-controls', 'zone5-diagram', 'zone7-responsive']
const VIEWPORTS = [
  { name: 'phone-360', width: 360, height: 800, hasTouch: true, isMobile: true },
  { name: 'phone-420', width: 420, height: 900, hasTouch: true, isMobile: true },
  { name: 'desktop-1280', width: 1280, height: 900, hasTouch: false, isMobile: false },
]

const readFixture = (name) => readFileSync(join(root, 'test', 'fixtures', 'gallery', `${name}.iui`), 'utf8')

function buildPage() {
  const fixtures = FIXTURES.map((name) => ({ name, source: readFixture(name) }))
  const run = `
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
    const stage = document.createElement('div')
    document.getElementById('root').appendChild(stage)
    for (const fixture of fixtures) {
      const section = document.createElement('section')
      section.setAttribute('data-zone', fixture.name)
      section.style.display = 'block'
      stage.appendChild(section)
      mountElement(embeds.renderBlock(fixture.source), section)
    }
    // 等布局与 ResizeObserver 溢出测量落定后再放行。
    setTimeout(() => { window.__responsiveReady = true }, 300)
  `
  const html = renderPage(run, { width: 1280 })
  mkdirSync(folder, { recursive: true })
  const file = join(folder, 'e2e-responsive.html')
  writeFileSync(file, html, 'utf8')
  return file
}

async function measureGrids(page) {
  return page.evaluate(() => {
    const count = (el) => {
      const value = getComputedStyle(el).gridTemplateColumns.trim()
      return value === '' ? 0 : value.split(/\s+/u).filter(Boolean).length
    }
    return [...document.querySelectorAll('[data-zone]')].flatMap((section) => {
      const zone = section.getAttribute('data-zone')
      return [...section.querySelectorAll('[data-iui-grid-cols]')].slice(0, 4).map((el) => ({
        zone,
        container: el.getAttribute('data-iui-container'),
        declared: Number(el.getAttribute('data-iui-grid-cols')),
        computed: count(el),
      }))
    })
  })
}

/** 用真实 Tab 键把焦点送到表格滚动容器，再验证焦点环与键盘滚动。 */
async function verifyTableKeyboard(page) {
  const target = await page.evaluate(() => {
    const wrappers = [...document.querySelectorAll('[data-zone="zone7-responsive"] [data-iui-table]')]
    const index = wrappers.findIndex((el) => el.scrollWidth > el.clientWidth + 1)
    if (index === -1) return { index: -1 }
    wrappers[index].setAttribute('data-e2e-table', '1')
    const el = wrappers[index]
    return {
      index,
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
      tabIndex: el.tabIndex,
      overflow: el.getAttribute('data-iui-table-overflow'),
      hintVisible: el.querySelector('.miopiik-table-hint') !== null
        && getComputedStyle(el.querySelector('.miopiik-table-hint')).display !== 'none',
    }
  })
  if (target.index === -1) return { ...target, focused: false, reason: 'no overflowing table' }
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    document.body.focus()
  })
  let focused = false
  for (let index = 0; index < 240; index += 1) {
    await page.keyboard.press('Tab')
    focused = await page.evaluate(() => document.activeElement !== null && document.activeElement.hasAttribute('data-e2e-table'))
    if (focused) break
  }
  if (!focused) return { ...target, focused: false, reason: 'tab did not reach table wrapper' }
  const focusState = await page.evaluate(() => {
    const el = document.querySelector('[data-e2e-table]')
    const style = getComputedStyle(el)
    return {
      focusVisible: el.matches(':focus-visible'),
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      outlineColor: style.outlineColor,
      before: el.scrollLeft,
    }
  })
  await page.keyboard.press('ArrowRight')
  const afterRight = await page.evaluate(() => document.querySelector('[data-e2e-table]').scrollLeft)
  await page.keyboard.press('End')
  const afterEnd = await page.evaluate(() => document.querySelector('[data-e2e-table]').scrollLeft)
  await page.keyboard.press('Home')
  const afterHome = await page.evaluate(() => document.querySelector('[data-e2e-table]').scrollLeft)
  // 横向滚动容器不得吞掉页面的纵向滚轮：指针悬停在表格上时滚轮应继续滚动页面。
  await page.locator('[data-e2e-table]').hover()
  const pageScrollBefore = await page.evaluate(() => window.scrollY)
  await page.mouse.wheel(0, 260)
  await page.waitForTimeout(180)
  const pageScrollAfter = await page.evaluate(() => window.scrollY)
  return { ...target, focused, ...focusState, afterRight, afterEnd, afterHome, pageScrollBefore, pageScrollAfter }
}

async function verifyTouch(page) {
  const zone3 = page.locator('[data-zone="zone3-interactive"]')
  const choices = zone3.locator('.miopiik-choice')
  const metric = zone3.locator('[data-iui-metric="交互渲染总量"]')
  const pressedBefore = await choices.evaluateAll((els) => els.map((el) => el.getAttribute('aria-pressed')))
  const metricBefore = await metric.innerText()
  await zone3.locator('button', { hasText: '近 30 天' }).tap()
  await page.waitForTimeout(180)
  const pressedAfter = await choices.evaluateAll((els) => els.map((el) => el.getAttribute('aria-pressed')))
  const metricAfter = await metric.innerText()

  const toggle = page.locator('[data-zone="zone4-controls"] .miopiik-switch')
  const checkedBefore = await toggle.getAttribute('aria-checked')
  const stateBefore = await page.locator('[data-zone="zone4-controls"] [data-iui-toggle]').getAttribute('data-iui-toggle')
  await toggle.tap()
  await page.waitForTimeout(180)
  const checkedAfter = await toggle.getAttribute('aria-checked')
  const stateAfter = await page.locator('[data-zone="zone4-controls"] [data-iui-toggle]').getAttribute('data-iui-toggle')

  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
  const targets = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('[data-zone] .miopiik-ctl, [data-zone] [data-iui-input] input')]
    return nodes.map((el) => {
      const rect = el.getBoundingClientRect()
      return { width: Math.round(rect.width), height: Math.round(rect.height), text: (el.textContent || el.getAttribute('aria-label') || '').slice(0, 12) }
    })
  })
  const minTargetHeight = targets.reduce((min, target) => Math.min(min, target.height), Infinity)
  return {
    coarse,
    minTargetHeight,
    segmented: { pressedBefore, pressedAfter, metricBefore, metricAfter },
    toggle: { checkedBefore, checkedAfter, stateBefore, stateAfter },
  }
}

async function main() {
  if (!existsSync(CHROMIUM)) {
    console.error(`找不到 Chromium：${CHROMIUM}（可用 MIOPIIK_CHROMIUM 指定）`)
    process.exitCode = 1
    return
  }
  let playwright
  try {
    playwright = loadPlaywright()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
    return
  }
  const pageFile = buildPage()
  const report = { chromium: CHROMIUM, page: pageFile, viewports: [], failures: [] }
  const fail = (message) => {
    report.failures.push(message)
    console.error('FAIL ' + message)
  }
  const browser = await playwright.chromium.launch({ executablePath: CHROMIUM, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
  try {
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: viewport.hasTouch,
        isMobile: viewport.isMobile,
        deviceScaleFactor: 1,
      })
      const page = await context.newPage()
      const pageErrors = []
      page.on('pageerror', (error) => pageErrors.push(String(error && error.message)))
      await page.goto('file://' + pageFile)
      await page.waitForFunction(() => window.__responsiveReady === true, null, { timeout: 20000 })
      const entry = { name: viewport.name, viewport, pageErrors }
      const pageMetrics = await page.evaluate(() => ({
        innerWidth: window.innerWidth,
        docClientWidth: document.documentElement.clientWidth,
        docScrollWidth: document.documentElement.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
      }))
      entry.pageMetrics = pageMetrics
      if (pageMetrics.docScrollWidth > pageMetrics.innerWidth + 1) {
        fail(`${viewport.name}: 页面横向溢出 ${pageMetrics.docScrollWidth}/${pageMetrics.innerWidth}`)
      }
      if (pageErrors.length > 0) fail(`${viewport.name}: 页面运行时错误 ${pageErrors.join(' | ')}`)

      const grids = await measureGrids(page)
      entry.grids = grids
      const gridOf = (zone, container) => grids.find((grid) => grid.zone === zone && grid.container === container)
      const zone2Grid = gridOf('zone2-data', 'grid')
      const zone7Grid = gridOf('zone7-responsive', 'grid')
      if (viewport.width === 1280) {
        if (zone2Grid === undefined || zone2Grid.computed !== 3) fail(`${viewport.name}: zone2 三列网格应保留 3 列，实际 ${zone2Grid?.computed ?? 0}`)
        if (zone7Grid === undefined || zone7Grid.computed !== 4) fail(`${viewport.name}: zone7 四列网格应保留 4 列，实际 ${zone7Grid?.computed ?? 0}`)
      } else {
        for (const [label, grid] of [['zone2', zone2Grid], ['zone7', zone7Grid]]) {
          if (grid === undefined || grid.computed > 2) fail(`${viewport.name}: ${label} 网格应折叠到 <=2 列，实际 ${grid?.computed ?? 0}`)
        }
      }

      entry.table = await verifyTableKeyboard(page)
      if (!entry.table.focused) fail(`${viewport.name}: 未能用 Tab 聚焦表格滚动容器（${entry.table.reason ?? 'unknown'}）`)
      else {
        if (!entry.table.focusVisible || entry.table.outlineStyle !== 'solid' || entry.table.outlineWidth !== '2px') {
          fail(`${viewport.name}: 表格焦点环缺失 ${JSON.stringify({ focusVisible: entry.table.focusVisible, outlineStyle: entry.table.outlineStyle, outlineWidth: entry.table.outlineWidth })}`)
        }
        if (!(entry.table.afterRight > entry.table.before)) fail(`${viewport.name}: ArrowRight 未改变 scrollLeft ${entry.table.before} -> ${entry.table.afterRight}`)
        const maxScrollLeft = entry.table.scrollWidth - entry.table.clientWidth
        if (Math.abs(entry.table.afterEnd - maxScrollLeft) > 2) fail(`${viewport.name}: End 未滚到最右 ${entry.table.afterEnd}（应为 ${maxScrollLeft}）`)
        if (entry.table.afterHome !== 0) fail(`${viewport.name}: Home 未回到 0（${entry.table.afterHome}）`)
        if (!(entry.table.pageScrollAfter > entry.table.pageScrollBefore)) fail(`${viewport.name}: 表格容器吞掉了纵向滚轮（${entry.table.pageScrollBefore} -> ${entry.table.pageScrollAfter}）`)
        if (entry.table.tabIndex !== 0) fail(`${viewport.name}: 表格滚动容器 tabIndex=${entry.table.tabIndex}`)
        if (entry.table.overflow !== '1') fail(`${viewport.name}: 宽表缺少 data-iui-table-overflow=1`)
        if (!entry.table.hintVisible) fail(`${viewport.name}: 宽表缺少可见滚动提示`)
      }

      if (viewport.hasTouch) {
        entry.touch = await verifyTouch(page)
        const touch = entry.touch
        const pressedChanged = JSON.stringify(touch.segmented.pressedBefore) !== JSON.stringify(touch.segmented.pressedAfter)
        if (!pressedChanged) fail(`${viewport.name}: 触摸分段选项未改变 aria-pressed`)
        if (!touch.segmented.metricBefore.includes('12,480') || !touch.segmented.metricAfter.includes('48,296')) {
          fail(`${viewport.name}: 触摸分段选项未更新绑定指标文本（${touch.segmented.metricBefore} -> ${touch.segmented.metricAfter}）`)
        }
        if (touch.toggle.checkedBefore === touch.toggle.checkedAfter) fail(`${viewport.name}: 触摸开关未翻转 aria-checked`)
        if (touch.toggle.stateBefore === touch.toggle.stateAfter) fail(`${viewport.name}: 触摸开关未翻转 data-iui-toggle`)
        if (touch.coarse && touch.minTargetHeight < 36) fail(`${viewport.name}: 粗指针目标最小高度 ${touch.minTargetHeight}px < 36px`)
      }
      report.viewports.push(entry)
      await context.close()
    }
  } finally {
    await browser.close()
  }
  console.log(JSON.stringify(report, null, 2))
  if (report.failures.length > 0) {
    console.error(`响应式画廊 E2E 失败：${report.failures.length} 项`)
    process.exitCode = 1
  }
}

await main()
