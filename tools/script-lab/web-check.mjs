#!/usr/bin/env node
// Real rc.2 UI, disposable HOME, no account or model. Only the clipboard is a spy.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib'
import { CHROMIUM, DSH_DIR, loadPlaywright } from '../dev-env.mjs'
import { migrate } from '../migrate-iui.mjs'
import { stage } from './stage.mjs'

const sid = 'session-6b9e3351-6388-4dfd-b024-e2b1ce0cda29'
const wid = 'workspace-22cabd73-6df3-45f4-9682-182c0717531b'
const matrix = process.argv.includes('--matrix')
const fp1 = matrix || process.argv.includes('--fp1')
const lesson = matrix ? migrate(readFileSync(new URL('examples/flash-matrix.md', import.meta.url), 'utf8')) : null
if (matrix) assert.deepEqual(lesson.report.map(item => item.status), ['converted'])
const demo = matrix
  ? lesson.markdown.trim().split('\n').slice(1, -1).join('\n')
  : readFileSync(new URL(fp1 ? 'examples/fp1.html' : 'examples/optics.html', import.meta.url), 'utf8').trim()
const bin = join(DSH_DIR, 'lib/bin.js')
const interactive = process.argv.includes('--interactive')
const home = mkdtempSync(join(tmpdir(), 'iui-lab-'))
const cwd = join(home, 'workspace')
const root = join(home, '.dsh')
const env = { HOME: home, DSH_HOME: root, LANG: 'C.UTF-8', PATH: '/usr/bin:/bin', NO_COLOR: '1', TERM: 'dumb' }

function prepare() {
  mkdirSync(cwd)
  writeFileSync(join(cwd, 'optics.html.txt'), demo)
  execFileSync(process.execPath, [bin, 'web', '--dump-config'], { cwd, env, stdio: 'ignore', timeout: 20000 })
  const profile = join(root, 'profiles/web')
  const file = join(profile, 'package.json')
  const pkg = JSON.parse(readFileSync(file))
  const modules = join(profile, 'node_modules')
  mkdirSync(modules, { recursive: true })
  stage(join(modules, 'miopiik-iui'))
  // Observe only the synthetic draft via the real DSH reference controller. Never submit.
  if (!interactive) {
    const client = join(modules, 'miopiik-iui/client.js')
    writeFileSync(client, readFileSync(client, 'utf8').replace('function registerContext(ctx) {',
      `function registerContext(ctx) {
        window.readTestReference = async () => {
          const scope = ctx.sessions.scope('${sid}')
          const input = scope.get('conversation').input.for(scope)
          const item = input.state.getSnapshot().occurrences.find(o => o.source === 'miopiik-iui')
          if (!item) return null
          return ctx.inputTriggers.sessionOf(scope).serializeReference(item.source, item.ref, new AbortController().signal)
        }`))
  }
  pkg.dependencies['miopiik-iui'] = JSON.parse(readFileSync(join(modules, 'miopiik-iui/package.json'))).version
  pkg.dsh.profile.bundles.push('miopiik-iui')
  writeFileSync(file, JSON.stringify(pkg))
  const path = join(root, 'sessions', '--' + cwd.slice(1).replaceAll('/', '-') + '--', sid)
  mkdirSync(path, { recursive: true })
  const now = Date.now() - 10000
  const rows = [{ type: 'session', version: 4, id: sid, createdAt: now, cwd, isSeeded: false,
    delegationDepth: 0, agentPreset: 'standard' }]
  function event(type, data) {
    const entry = { type, seq: rows.length - 1, time: now + rows.length * 50, data }
    if (type.endsWith('/message')) entry.surfaceOp = 'append'
    rows.push(entry)
  }
  const step = { turn: 1, step: 1 }
  event('turn/start', { turn: 1 })
  event('step/start', step)
  event('user/message', { role: 'user', content: [{ type: 'text', text: matrix && !interactive ? '【IUI 页面数据】{"历史参数":37}\n讲解 FP1 矩阵乘法' : fp1 ? '讲解 FP1 矩阵乘法'  : '光的反射有什么规律？' }], source: { kind: 'user' }, id: 'msg-a' })
  event('session/title', { title: fp1 ? 'FP1 · 矩阵乘法' : 'IUI · 光的反射', messageSeqs: [], source: { kind: 'user' } })
  const text = matrix ? lesson.markdown : fp1 ? ['```html', demo, '```'].join('\n') : ['入射角和反射角都从法线量起，两者始终相等。', '',
    '<div><svg viewBox="0 0 320 20"><circle cx="10" cy="10" r="8"/></svg><p>示意</p></div>', '',
    '```html', demo, '```',
    '', '```iui-js', '<p id="old"></p><script>document.getElementById("old").textContent="已启动"</script>', '```',
    '', '<mi-meter value="23"></mi-meter>', '', '```iui', '<ui><text text="旧版测试"/></ui>', '```',
    '', '```html', '<details><summary>法线是什么？</summary>经过入射点、垂直于镜面的直线。</details>', '```'].join('\n')
  event('assistant/message', { ...step, message: { role: 'assistant', content: [{ type: 'text', text }],
    source: { kind: 'model', provider: 'test', model: 'offline' }, id: 'msg-b' },
    usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, totalTokens: 0 }, stream: [] })
  event('step/end', step)
  event('turn/end', { turn: 1, reason: { kind: 'completed' } })
  writeFileSync(join(path, 'session.v4.jsonl.zstd'), Buffer.concat(rows.map(row => zstdCompressSync(JSON.stringify(row) + '\n'))))
  mkdirSync(join(root, 'storages'), { recursive: true })
  const time = new Date(now).toISOString()
  writeFileSync(join(root, 'storages/workspace.json'), JSON.stringify({
    unit: { name: 'workspace', version: 2 },
    global: { initialized: true, workspaceIds: [wid], archivedSessionIds: [], pinnedSessionIds: [] },
    tables: { workspaces: { [wid]: { path: cwd, title: 'IUI Lab', sessionIds: [sid], createdAt: time, updatedAt: time } } },
  }))
}

async function serve(child) {
  let output = ''
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('DSH startup timed out')), 20000)
    function inspect(chunk) {
      output += chunk
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[a-zA-Z0-9_~-]+/u)
      if (match) {
        clearTimeout(timer)
        resolve(match[0])
      }
    }
    child.stdout.on('data', inspect)
    child.stderr.on('data', inspect)
    child.once('exit', () => { clearTimeout(timer); reject(new Error('DSH exited')) })
  })
  return url
}

async function check(page, url) {
  const logPath = join(root, 'sessions', '--' + cwd.slice(1).replaceAll('/', '-') + '--', sid, 'session.v4.jsonl.zstd')
  const original = readFileSync(logPath)
  const errors = []
  page.on('pageerror', error => errors.push(error.name))
  await page.route('**/*', r => new URL(r.request().url()).origin === new URL(url).origin ? r.continue() : r.abort())
  await page.addInitScript(() => {
    window.copied = []
    Object.defineProperty(navigator, 'clipboard', { value: { async writeText(text) { window.copied.push(text) } } })
  })
  page.setDefaultTimeout(6500)
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 })
  const button = name => page.getByRole('button', { name, exact: true })
  const row = page.locator('[data-row-key="session:' + sid + '"]')
  await row.waitFor()
  await button('继续').click({ timeout: 2500 }).catch(() => {})
  await button('关闭').click({ timeout: 2500 }).catch(() => {})
  if (!fp1 && !interactive) {
    await button('插件').click()
    await button('MiOpIIk IUI').click()
    const migration = page.locator('[data-iui-migration]')
    await migration.locator('summary').click()
    const response = page.waitForResponse(r => r.url().endsWith('/api/miopiik-iui/migration'))
    await migration.getByText('扫描并迁移').click()
    assert.equal((await response).status(), 200)
    const download = page.waitForEvent('download')
    await migration.getByText('下载 Markdown 副本').click()
    const copy = readFileSync(await (await download).path(), 'utf8')
    assert.match(copy, /<p>旧版测试<\/p>/)
    assert.doesNotMatch(copy, /光的反射有什么规律/)
    console.log('OK migration download, assistant only')
    const toggle = page.locator('[data-iui-plugin-settings]').getByRole('switch', { name: '自动引用 IUI 状态' })
    assert.equal(await toggle.getAttribute('aria-checked'), 'true')
    if (process.env.IUI_SETTINGS_SCREEN) await page.screenshot({ path: process.env.IUI_SETTINGS_SCREEN })
    await toggle.click()
    await page.waitForFunction(() => localStorage.getItem('miopiik.iui.autoContext') === '0')
    await page.keyboard.press('Escape')
    await page.reload()
    await row.waitFor()
    await button('关闭').click({ timeout: 1800 }).catch(() => {})
    await page.keyboard.press('Escape')
  }
  await row.click()
  const panel = page.locator('[data-iui-lab]:not([data-iui-history] *)')
  const click = name => panel.getByRole('button', { name, exact: true }).click()
  const sample = panel.frameLocator('iframe')
  const editor = page.locator('[contenteditable=true]')
  const preview = panel.locator('aside')
  await panel.waitFor()
  if (!fp1 && !interactive) {
    await page.frameLocator('[data-iui-history="iui"] iframe').getByText('旧版测试').waitFor({ timeout: 5000 })
    const meter = page.locator('mark').filter({hasText:'23%'})
    await meter.waitFor()
    const old = page.locator('[data-iui-history="iui-js"]')
    await old.waitFor()
    assert.equal(await old.locator('iframe').count(), 0)
    await old.getByText('运行 JS').click()
    await old.frameLocator('iframe').getByText('已启动').waitFor()
    await button('插件').click()
    await button('MiOpIIk IUI').click()
    const migration = page.locator('[data-iui-migration]')
    if (!await migration.getByText('撤销迁移').isVisible()) await migration.locator('summary').click()
    await migration.getByText('撤销迁移').click()
    await migration.getByText(/已撤销/).waitFor()
    await page.keyboard.press('Escape')
    await page.locator('[data-iui-history]').first().waitFor({ state: 'detached' })
    await meter.waitFor({ state: 'detached' })
    await page.reload()
    await row.waitFor()
    await button('关闭').click({ timeout: 1800 }).catch(() => {})
    await page.keyboard.press('Escape')
    await row.click()
    await panel.waitFor()
    await page.getByText(/旧版测试/).first().waitFor()
    assert.equal(await page.locator('[data-iui-history]').count(), 0)
    assert.equal(await meter.count(), 0)
    const after = readFileSync(logPath)
    assert.deepEqual(after.subarray(0, original.length), original)
    if (after.length > original.length) {
      const appended = zstdDecompressSync(after.subarray(original.length)).toString().trim().split('\n')
      for (const line of appended) {
        assert.ok(['session/end-seed', 'permission/preset', 'sandbox/mode', 'approval/policy'].includes(JSON.parse(line).type))
      }
    }
    console.log('OK restored after reload, JS manual start, undo')
  }
  if (!fp1) {
    assert.equal(await page.locator('iframe[data-miopiik-html-doc]').getAttribute('sandbox'), 'allow-same-origin')
    const image = page.locator('[data-iui-output="static-svg"] img')
    await image.waitFor()
    assert.ok(await image.evaluate(async img => { await img.decode(); return img.naturalWidth > 0 }))
  }
  assert.equal(await panel.locator('iframe').count(), 0)
  await click('运行 JS')
  await sample.locator(matrix ? '#mm' : fp1 ? '#fp' : '#angle').waitFor()
  if (interactive) {
    console.log('仅供演示。剪贴板已模拟，关闭试验窗口即可清理临时目录。')
    await page.waitForEvent('close', { timeout: 0 })
    return
  }
  if (matrix) {
    assert.equal(await page.evaluate(() => window.readTestReference()), null)
    const sent = page.getByRole('button', { name: 'IUI · 已引用状态' })
    assert.equal(await page.locator('[data-iui-preview]').count(), 0)
    assert.doesNotMatch(await page.locator('body').innerText(), /历史参数/)
    await sent.click()
    await page.locator('[data-iui-preview]').getByText(/37/).first().waitFor()
    await sent.click()
    await sample.locator('#mm button').nth(2).click()
    await editor.getByText('IUI · 当前状态').click()
    await page.locator('[data-iui-preview]').waitFor()
    await page.getByRole('button', { name: '收起状态' }).click()
    await page.locator('[data-iui-preview]').waitFor({ state: 'hidden' })
    await sample.locator('#s1').press('End')
    await sample.locator('#s2').press('Home')
    for (const [k, a] of [[1,1],[1,0],[2,1],[3,1]]) {
      await sample.locator('[data-k="' + k + '"][data-a="' + a + '"]').press('Enter')
    }
    // Read and assert the same serialized snapshot after the sandbox and host have both flushed.
    const data = await page.evaluate(async () => {
      const deadline = performance.now() + 5000
      do {
        const raw = await window.readTestReference()
        const state = raw && JSON.parse(raw.slice(raw.indexOf('{')))
        if (state?.最近操作?.length === 7 && state.最近操作[6].反馈?.includes('顺序要反过来')) return state
        await new Promise(resolve => setTimeout(resolve, 30))
      } while (performance.now() < deadline)
      throw Error('Timed out waiting for final panel feedback')
    })
    assert.deepEqual(data.最近操作.map(x => x.操作), ['43','先','后','对','错','对','对'])
    assert.deepEqual(data.当前同组样式突出项.map(x => x[1]), ['43','无','错','对','对'])
    assert.match(data.最近操作[0].反馈, /3×5.*4×7.*43/)
    assert.equal(data.s1, '剪切')
    assert.equal(data.s2, '旋转90°')
    assert.equal(await editor.getByText('IUI · 当前状态').count(), 1)
    await editor.press('Control+a')
    await editor.press('Backspace')
    await page.waitForFunction(() => !document.querySelector('[contenteditable=true]').innerText.includes('IUI'))
    await sample.locator('#mm button').first().click()
    await page.waitForTimeout(300)
    assert.equal(await page.evaluate(() => window.readTestReference()), null)
    assert.equal(await page.getByText('引用全部 IUI 状态').count(), 0)
    assert.deepEqual(errors, [])
    console.log('OK original Flash lesson: native chip, 7 interactions, 5 visual groups')
    return
  }
  if (fp1) {
    assert.equal(await page.evaluate(() => window.readTestReference()), null)
    await sample.locator('#product button').first().click()
    const dock = page.locator('[data-iui-context]')
    await editor.getByText('IUI · 当前状态').click()
    await dock.getByText(/-4/).first().waitFor()
    await sample.getByText('变换顺序', { exact: true }).click()
    await sample.locator('#order').click()
    await dock.getByText(/BA/).first().waitFor()
    assert.match(await page.evaluate(() => window.readTestReference()), /-2, 1/)
    await click('停止')
    assert.deepEqual(errors, [])
    await editor.getByText('IUI · 当前状态').waitFor({ state: 'hidden' })
    assert.equal(await page.evaluate(() => window.readTestReference()), null)
    console.log('OK FP1 Web: cell, BA, active reference, stop')
    return
  }
  assert.deepEqual(await sample.locator('body').evaluate(() => [
    window.origin, document.baseURI.startsWith('blob:'), document.referrer, Object.keys(window.dsh),
  ]), ['null', true, '', ['copy', 'draft', 'context']])
  const question = '入射角为 38° 时，入射光线与反射光线的夹角是多少？'
  await sample.locator('#ask').click()
  await preview.getByText(question).waitFor()
  assert.equal((await editor.innerText()).trim(), '')
  await click('填入空草稿')
  await editor.getByText(question).or(editor.filter({ hasText: question })).first().waitFor()
  await sample.locator('#angle').fill('54')
  await page.waitForTimeout(400)
  await sample.locator('#ask').click()
  await click('填入空草稿')
  await panel.getByText('已保留原草稿和附件').waitFor()
  assert.equal((await editor.innerText()).trim(), question)
  await click('取消')
  await page.waitForTimeout(400)
  await sample.locator('#copy').click()
  await preview.waitFor()
  assert.deepEqual(await page.evaluate(() => window.copied), [])
  await click('确认复制')
  assert.deepEqual(await page.evaluate(() => window.copied), ['镜面反射时，入射角与反射角均为 54°（相对法线）。'])
  await click('停止')
  assert.equal(await panel.locator('iframe').count(), 0)
  await click('运行 JS')
  assert.equal(await sample.locator('#angle').inputValue(), '38')
  await sample.locator('#ask').click()
  await preview.waitFor()
  await page.getByText('新会话', { exact: true }).first().click()
  await panel.waitFor({ state: 'hidden' })
  await button('关闭').click({ timeout: 2500 }).catch(() => {})
  await row.click()
  await panel.waitFor()
  assert.equal(await panel.locator('iframe,aside').count(), 0)
  await click('运行 JS')
  const dock = page.locator('[data-iui-context]')
  await sample.locator('#angle').press('ArrowRight')
  await page.waitForTimeout(150)
  assert.equal(await page.evaluate(() => window.readTestReference()), null)
  await sample.locator('#angle').press('ArrowLeft')
  await dock.getByText('引用全部 IUI 状态').click()
  await page.waitForTimeout(300)
  assert.match(await page.evaluate(() => window.readTestReference()), /"angle":38/)
  await sample.locator('#angle').fill('55')
  await editor.getByText('IUI · 当前状态').click()
  await dock.getByText(/55/).first().waitFor()
  await click('打开 optics.html.txt L99')
  const line = page.getByText("byId('reflected').setAttribute('d',", { exact: false }).last()
  await line.waitFor()
  await page.waitForTimeout(600)
  assert.ok(await line.evaluate(el => el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().top < innerHeight))
  assert.match(await page.evaluate(() => window.readTestReference()), /"angle":55/)
  await editor.click()
  await page.waitForTimeout(200)
  await editor.evaluate(el => {
    el.focus()
    const selection = window.getSelection()
    selection.selectAllChildren(el)
    selection.collapseToEnd()
  })
  for (let i = 0; i < 4 && await page.evaluate(() => window.readTestReference()); i++) {
    await editor.press('Backspace')
    await page.waitForTimeout(100)
  }
  assert.equal((await editor.innerText()).trim(), question)
  await dock.getByText('引用全部 IUI 状态').waitFor()
  assert.equal(await page.evaluate(() => window.readTestReference()), null)
  console.log('OK live reference 38 → 55, sidebar L99, detach')
  assert.deepEqual(errors, [])
  console.log('OK DSH Web: manual run, empty draft, preserve, clipboard spy, restart, session switch')
}

let server, browser
try {
  prepare()
  server = spawn(process.execPath, [bin, 'web', '--no-open', '--host', '127.0.0.1', '--port', '0'], { cwd, env })
  const url = await serve(server)
  const denied = await fetch(new URL('/api/miopiik-iui/migration', url), {
    method: 'POST', headers: { 'x-iui-action': 'export' }, redirect: 'manual',
  })
  assert.ok([401, 403].includes(denied.status), 'unauthenticated migration HTTP ' + denied.status)
  browser = await loadPlaywright().chromium.launch({ executablePath: CHROMIUM, chromiumSandbox: true, headless: !interactive })
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1320, height: 960 } })
  await check(page, url)
} finally {
  await browser?.close()
  if (server?.exitCode === null && server.signalCode === null) {
    const exit = once(server, 'exit')
    server.kill()
    const timer = setTimeout(() => server.kill('SIGKILL'), 9000)
    await exit
    clearTimeout(timer)
  }
  rmSync(home, { recursive: true, force: true })
}
