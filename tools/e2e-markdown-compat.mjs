#!/usr/bin/env node
/**
 * MIO-57 / MIO-66 隔离真实浏览器证据：在隔离 DSH（alpha.4 / rc.5）+ 假模型 + 真实 Chromium
 * 里发消息，验证卡片两侧 Markdown 完整性、引用式链接跨卡片解析、行内 token 嫁接、思考行折叠、
 * 代码示例不渲染卡片、流式中段无 pageerror，以及非法 iui 的局部降级。
 *
 *   node tools/e2e-markdown-compat.mjs \
 *     --base http://127.0.0.1:3091 \
 *     --log .dsh/tmp/iso/logs/dsh-alpha4.log \
 *     --install .dsh/tmp/iso/install-alpha4 \
 *     --profile .dsh/tmp/iso/home-alpha4/profiles/web \
 *     --out .dsh/tmp/iso/evidence --label alpha4
 *
 * 只使用隔离环境：登录 token 从传入的隔离 dsh 启动日志里取；Playwright 模块从
 * MIOPIIK_PLAYWRIGHT_DIR（默认本机 DSH web profile 的 node_modules，只读 require 模块本体）；
 * Chromium 用 MIOPIIK_CHROMIUM（默认 /usr/bin/chromium）。不读任何其他 profile 配置/凭据，
 * 不接触正在使用的服务实例。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { SCENARIOS } from './mock-openai-provider.mjs'

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : fallback
}
const BASE = option('base', 'http://127.0.0.1:3091').replace(/\/$/u, '')
const LOG = resolve(option('log', '.dsh/tmp/iso/logs/dsh-alpha4.log'))
const INSTALL = resolve(option('install', '.dsh/tmp/iso/install-alpha4'))
const PROFILE = resolve(option('profile', '.dsh/tmp/iso/home-alpha4/profiles/web'))
const OUT = resolve(option('out', '.dsh/tmp/iso/evidence'))
const LABEL = option('label', 'alpha4')
const SCENARIO_LIST = option('scenarios', 'mixed,fallback').split(',').map((value) => value.trim()).filter(Boolean)
const PLAYWRIGHT_DIR = resolve(process.env.MIOPIIK_PLAYWRIGHT_DIR ?? join(homedir(), '.dsh', 'profiles', 'web', 'node_modules'))
const CHROMIUM = process.env.MIOPIIK_CHROMIUM ?? '/usr/bin/chromium'
const PROMPT_PREFIX = option('prompt-prefix', '请按示例输出：')

const requireFromPlaywright = createRequire(join(PLAYWRIGHT_DIR, 'index.cjs'))
const { chromium } = requireFromPlaywright('playwright')

const MIXED = SCENARIOS.mixed.content
const FALLBACK = SCENARIOS.fallback.content
const MIXED_MARKERS = {
  before: '先说结论，再看示意。',
  cardText: '卡片内容',
  afterRef: '卡片后再次引用：',
  badge: '完成',
  tail: 'const demo =',
}
const FALLBACK_MARKERS = { after: '结尾普通段落仍应渲染。', fallbackText: '降级示意', link: 'https://example.com/ok' }

const checks = []
function check(id, pass, expected, actual, detail) {
  checks.push({ id, pass: pass === true, expected, actual, ...(detail === undefined ? {} : { detail }) })
  return pass === true
}

/** 从隔离 dsh 启动日志里取本次 token URL（不读 journalctl、不读其他实例）。 */
function loginUrl() {
  const log = readFileSync(LOG, 'utf8')
  const matches = [...log.matchAll(/http:\/\/127\.0\.0\.1:(\d+)\/\?token=([A-Za-z0-9_-]+)/gu)]
  if (matches.length === 0) throw new Error(`隔离 dsh 日志里没有 token URL：${LOG}`)
  const last = matches[matches.length - 1]
  return { token: last[2], logPort: Number(last[1]), url: 'http://127.0.0.1:' + last[1] + '/?token=' + last[2] }
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

function versionOf(pkgDir, relName) {
  const manifest = readJson(join(pkgDir, 'node_modules', relName, 'package.json'))
  return manifest === null ? null : manifest.version
}

function realpathOf(path) {
  try {
    return realpathSync(path)
  } catch {
    return null
  }
}

function environment() {
  // ui-chat 实际被宿主加载的副本：隔离安装内的包目录（已替换为 hostpatch fork 时指向 fork）。
  const installUiChatDir = join(INSTALL, 'node_modules', '@deepseek-ai', 'dsh-client-ui-chat')
  const uiChatInstallResolved = realpathOf(installUiChatDir)
  const uiChatUpstreamDir = join(INSTALL, 'node_modules', '@deepseek-ai', 'dsh-client-ui-chat.upstream-bak')
  // profile 级覆盖（alpha.4/rc.5 的 bundle-plugin 绑定会让它失效，这里如实记录）。
  const profileOverrideDir = join(PROFILE, 'node_modules', '@deepseek-ai', 'dsh-client-ui-chat')
  const uiChatProfileOverride = existsSync(profileOverrideDir) ? realpathOf(profileOverrideDir) : null
  let chromiumVersion = null
  try {
    chromiumVersion = execFileSync(CHROMIUM, ['--version'], { encoding: 'utf8' }).trim()
  } catch {
    chromiumVersion = null
  }
  let mockBaseUrl = null
  try {
    mockBaseUrl = /baseURL:\s*(\S+)/u.exec(readFileSync(join(PROFILE, 'cordis.patch.yml'), 'utf8'))?.[1] ?? null
  } catch {
    mockBaseUrl = null
  }
  return {
    label: LABEL,
    baseUrl: BASE,
    logPath: LOG,
    installDir: INSTALL,
    profileDir: PROFILE,
    outDir: OUT,
    dshHome: dirname(dirname(PROFILE)),
    node: process.version,
    playwrightDir: PLAYWRIGHT_DIR,
    playwright: readJson(join(PLAYWRIGHT_DIR, 'playwright', 'package.json'))?.version ?? null,
    chromiumPath: CHROMIUM,
    chromiumVersion,
    dshVersion: versionOf(INSTALL, '@deepseek-ai/dsh'),
    uiChatUpstreamVersion: readJson(join(uiChatUpstreamDir, 'package.json'))?.version ?? versionOf(INSTALL, '@deepseek-ai/dsh-client-ui-chat'),
    uiChatInstallResolved,
    uiChatInstallVersion: readJson(join(installUiChatDir, 'package.json'))?.version ?? null,
    uiChatIsFork: uiChatInstallResolved !== null && !uiChatInstallResolved.startsWith(INSTALL + '/'),
    uiChatProfileOverride,
    uiChatProfileOverrideIgnored: uiChatProfileOverride !== null && uiChatInstallResolved !== uiChatProfileOverride,
    mockBaseUrl,
    llmPiAiVersion: versionOf(INSTALL, '@deepseek-ai/dsh-llm-pi-ai'),
    uiPrimitivesVersion: versionOf(INSTALL, '@deepseek-ai/dsh-client-ui-primitives'),
  }
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

/** 页内安装 MutationObserver：记录流式过程中卡片出现、文字增长、前后文字是否在场。 */
const TRACE_INSTALL = `(() => {
  const trace = { samples: [], startedAt: performance.now(), cardFirstSampleAt: null, lastAt: 0 };
  window.__miopiikTrace = trace;
  const responseStep = () => {
    const steps = [...document.querySelectorAll('[data-chat-flow-kind="assistant-step"]')];
    return steps.filter((step) => step.getAttribute('data-chat-group-part') !== 'reasoning').pop() ?? null;
  };
  const snapshot = () => {
    const step = responseStep();
    const text = step?.innerText ?? '';
    trace.samples.push({
      t: Math.round(performance.now() - trace.startedAt),
      streaming: step !== null && step.querySelector('[data-streaming]') !== null,
      textLen: text.length,
      hasCard: step !== null && step.querySelector('[data-iui-output]') !== null,
      cardCount: step === null ? 0 : step.querySelectorAll('[data-iui-output]').length,
      hasBefore: text.includes(${JSON.stringify(MIXED_MARKERS.before)}),
      hasAfter: text.includes(${JSON.stringify(MIXED_MARKERS.afterRef)}),
      rootCount: step === null ? 0 : step.querySelectorAll('[data-text-interaction-source]').length,
    });
    if (trace.cardFirstSampleAt === null && trace.samples.at(-1).hasCard) trace.cardFirstSampleAt = trace.samples.length - 1;
  };
  const observer = new MutationObserver(() => {
    const now = performance.now();
    if (now - trace.lastAt < 60) return;
    trace.lastAt = now;
    snapshot();
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  trace.stop = () => observer.disconnect();
  return true;
})()`

const TRACE_READ = `(() => {
  const trace = window.__miopiikTrace;
  if (trace === undefined) return null;
  return { samples: trace.samples, cardFirstSampleAt: trace.cardFirstSampleAt };
})()`

/** 等消息完成：response step 有内容、已不在流式、且出现 settled 的 MarkdownText 根。 */
async function waitSettled(page, tailMarker, timeoutMs = 45000) {
  const started = Date.now()
  let last = null
  while (Date.now() - started < timeoutMs) {
    last = await page.evaluate(() => {
      const steps = [...document.querySelectorAll('[data-chat-flow-kind="assistant-step"]')]
      const response = steps.filter((step) => step.getAttribute('data-chat-group-part') !== 'reasoning').pop() ?? null
      return {
        hasStep: response !== null,
        text: response?.innerText ?? '',
        streaming: response !== null && response.querySelector('[data-streaming]') !== null,
        settledRoots: response === null ? 0 : response.querySelectorAll('[data-text-interaction-source]').length,
      }
    })
    if (last.hasStep && last.text.includes(tailMarker) && last.streaming === false && last.settledRoots > 0) return last
    await sleep(120)
  }
  return last
}

/** 关掉首启的 “Preview Notice” / 产品提示等遮罩层；遮罩会拦截所有指针事件。 */
async function dismissStartupNotices(page) {
  for (let round = 0; round < 3; round += 1) {
    const dialogs = page.locator('[role="presentation"]')
    let clicked = false
    for (const label of [/^Continue$/u, /^继续$/u, /^Got it$/iu, /^知道了$/u, /^Start$/u]) {
      const button = page.getByRole('button', { name: label }).first()
      if ((await button.count()) === 0) continue
      if (!(await button.isVisible().catch(() => false))) continue
      await button.click({ timeout: 3000 }).catch(() => {})
      await page.waitForTimeout(350)
      clicked = true
      break
    }
    if (!clicked) {
      // 兜底：点遮罩对话框里的第一个可见按钮
      const fallback = dialogs.locator('button:visible').first()
      if ((await fallback.count()) === 0) break
      await fallback.click({ timeout: 3000 }).catch(() => {})
      await page.waitForTimeout(350)
    }
  }
}

async function newSession(page) {
  await dismissStartupNotices(page)
  const button = page.locator('button[class*="newSession"]').first()
  if (await button.count()) {
    await button.click()
    await page.waitForTimeout(1200)
  }
  const composer = page.locator('textarea, [contenteditable="true"]').first()
  await composer.waitFor({ timeout: 15000 })
  return composer
}

async function composerIsEmpty(page) {
  return page.evaluate(() => {
    const el = document.querySelector('textarea, [contenteditable="true"]')
    const value = el === null ? '' : (el.value ?? el.innerText ?? '')
    return String(value).trim() === ''
  })
}

async function sendPrompt(page, prompt) {
  const composer = page.locator('textarea, [contenteditable="true"]').first()
  await composer.click()
  await page.keyboard.insertText(prompt)
  await page.waitForTimeout(250)
  await page.keyboard.press('Enter')
}

/** 展开 turn-process（若折叠），让思考行可见；返回是否做过展开。 */
async function expandTurnProcess(page) {
  const hidden = await page.evaluate(() => document.querySelector('[data-turn-process-hidden="true"]') !== null)
  if (!hidden) return false
  const toggle = page.locator('[data-chat-flow-kind="turn-process"] button[aria-expanded]').last()
  if ((await toggle.count()) === 0) return false
  await toggle.click()
  await page.waitForTimeout(500)
  return true
}

/**
 * 思考行：存在、可展开、aria-expanded false → true → false，且折叠边界（行仍归属 reasoning 组）不变。
 * 说明：alpha.4 的 turn-process 面板里，思考行的几何位置被同坐标的消息代码块头遮挡
 * （elementFromPoint 命中 Ju0oDa_header），Playwright 坐标点击会被拦截；这里改用 DOM
 * click() 触发同一个 React onClick（仍然是真实点击事件链），并记录遮挡事实。
 */
async function exerciseThink(page) {
  const expandedProcess = await expandTurnProcess(page)
  const result = {
    expandedProcess,
    rows: await page.locator('[data-variant="think"]').count(),
    visible: await page.locator('[data-variant="think"]').last().isVisible().catch(() => false),
  }
  if (result.rows === 0) return result
  const probe = await page.evaluate(() => {
    const row = document.querySelector('[data-variant="think"] [data-disclosure-row="true"]')
    if (row === null) return null
    const rect = row.getBoundingClientRect()
    const point = { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) }
    const hit = document.elementFromPoint(point.x, point.y)
    return {
      aria: row.getAttribute('aria-expanded'),
      rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
      pointerObstructed: hit !== row && !row.contains(hit),
      hitClass: String(hit?.className ?? '').slice(0, 60),
    }
  })
  result.disclosure = probe
  result.hasDisclosure = probe !== null
  if (!result.hasDisclosure) return result
  const clickRow = () => page.evaluate(() => {
    const row = document.querySelector('[data-variant="think"] [data-disclosure-row="true"]')
    if (row === null) return null
    row.click()
    return row.getAttribute('aria-expanded')
  })
  result.ariaBefore = probe.aria
  if (result.ariaBefore === 'true') {
    await clickRow()
    await page.waitForTimeout(300)
    result.ariaBefore = (await page.evaluate(() => document.querySelector('[data-variant="think"] [data-disclosure-row="true"]')?.getAttribute('aria-expanded') ?? null))
  }
  result.ariaExpanded = await clickRow()
  await page.waitForTimeout(400)
  result.ariaExpanded = await page.evaluate(() => document.querySelector('[data-variant="think"] [data-disclosure-row="true"]')?.getAttribute('aria-expanded') ?? null)
  result.expandedText = await page.evaluate(() => (document.querySelector('[data-variant="think"]')?.textContent ?? '').replace(/\s+/gu, ' ').slice(0, 120))
  result.ariaCollapsed = await clickRow()
  await page.waitForTimeout(400)
  result.ariaCollapsed = await page.evaluate(() => document.querySelector('[data-variant="think"] [data-disclosure-row="true"]')?.getAttribute('aria-expanded') ?? null)
  result.method = probe.pointerObstructed ? 'dom-click (pointer obstructed by ' + probe.hitClass + ')' : 'pointer click'
  // 折叠边界不变：仍是同一行的 DisclosureRow，思考内容仍在同一 reasoning 流程项里。
  result.boundary = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-variant="think"]')]
    const last = rows.at(-1)
    const item = last?.closest('[data-chat-flow-kind="assistant-step"]')
    return {
      rowCount: rows.length,
      groupPart: item?.getAttribute('data-chat-group-part') ?? null,
      disclosureRows: last === undefined ? 0 : last.querySelectorAll('[data-disclosure-row="true"]').length,
    }
  })
  return result
}

/** 完整 DOM 断言快照（mixed 场景）。 */
const MIXED_SNAPSHOT = `(() => {
  const steps = [...document.querySelectorAll('[data-chat-flow-kind="assistant-step"]')];
  const response = steps.filter((step) => step.getAttribute('data-chat-group-part') !== 'reasoning').pop() ?? null;
  if (response === null) return { error: 'no-response-step' };
  const cardOk = response.querySelector('[data-iui-output="ok"]');
  const cardAny = response.querySelector('[data-iui-output]');
  const relation = (node) => {
    if (cardAny === null) return 'no-card';
    const pos = node.compareDocumentPosition(cardAny);
    if (pos & Node.DOCUMENT_POSITION_CONTAINED_BY) return 'card';
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return 'before';
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 'after';
    return 'same';
  };
  const roots = [...response.querySelectorAll('[data-text-interaction-source]')];
  const segmentContainers = [...response.querySelectorAll('[data-miopiik-segments="block"]')];
  let textSegments = 0;
  let segmentRoots = 0;
  const missingRootSegments = [];
  for (const container of segmentContainers) {
    for (const child of [...container.children]) {
      if (child.matches('[data-miopiik-block-wrap]')) continue;
      textSegments += 1;
      const root = child.matches('[data-text-interaction-source]') ? child : child.querySelector('[data-text-interaction-source]');
      if (root === null) missingRootSegments.push(child.outerHTML.slice(0, 120));
      else segmentRoots += 1;
    }
  }
  const links = [...response.querySelectorAll('a')].map((a) => ({ href: a.getAttribute('href'), text: (a.textContent ?? '').trim(), rel: relation(a) }));
  const pres = [...response.querySelectorAll('pre')].map((pre) => ({
    text: (pre.innerText ?? '').replace(/\\s+/gu, ' ').slice(0, 160),
    hasCard: pre.querySelector('[data-iui-output]') !== null,
    hasCodeUi: (pre.innerText ?? '').includes('<ui fallback="code">x</ui>'),
  }));
  const text = response.innerText;
  return {
    textLen: text.length,
    textTail: text.replace(/\\s+/gu, ' ').slice(-200),
    cardOk: cardOk !== null,
    cardAny: cardAny !== null,
    cardCount: response.querySelectorAll('[data-iui-output]').length,
    cardFormat: cardAny?.getAttribute('data-iui-format') ?? null,
    blockWraps: response.querySelectorAll('[data-miopiik-block-wrap]').length,
    segmentContainerCount: segmentContainers.length,
    segmentTextCount: textSegments,
    segmentRoots,
    missingRootSegments,
    roots: roots.map((root) => ({ rel: relation(root), attr: root.getAttribute('data-text-interaction-source'), text: (root.innerText ?? '').replace(/\\s+/gu, ' ').slice(0, 80) })),
    links,
    pres,
    grafts: [...response.querySelectorAll('[data-miopiik-graft]')].map((node) => ({ kind: node.getAttribute('data-miopiik-graft'), text: (node.innerText ?? '').replace(/\\s+/gu, ' ').slice(0, 40) })),
    fallbacks: [...response.querySelectorAll('[data-miopiik-embed-fallback]')].map((node) => node.getAttribute('data-miopiik-embed-fallback')),
    literalRefs: { '[refA]': text.includes('[refA]'), '[引用A][refA]': text.includes('[引用A][refA]') },
    markers: {
      before: text.includes(${JSON.stringify(MIXED_MARKERS.before)}),
      afterRef: text.includes(${JSON.stringify(MIXED_MARKERS.afterRef)}),
      badgeText: text.includes(${JSON.stringify(MIXED_MARKERS.badge)}),
      tail: text.includes(${JSON.stringify(MIXED_MARKERS.tail)}),
    },
  };
})()`

const FALLBACK_SNAPSHOT = `(() => {
  const steps = [...document.querySelectorAll('[data-chat-flow-kind="assistant-step"]')];
  const response = steps.filter((step) => step.getAttribute('data-chat-group-part') !== 'reasoning').pop() ?? null;
  if (response === null) return { error: 'no-response-step' };
  const text = response.innerText;
  const invalid = response.querySelector('[data-iui-output="invalid"]');
  const ok = response.querySelector('[data-iui-output="ok"]');
  const embedFallback = response.querySelector('[data-miopiik-embed-fallback]');
  const summary = invalid?.querySelector('[data-iui-summary]') ?? null;
  return {
    textLen: text.length,
    textTail: text.replace(/\\s+/gu, ' ').slice(-200),
    invalidCard: invalid !== null,
    okCard: ok !== null,
    embedFallback: embedFallback === null ? null : (embedFallback.getAttribute('data-miopiik-embed-fallback') ?? ''),
    summaryText: summary?.innerText?.trim() ?? null,
    diagnostics: invalid?.getAttribute('data-iui-diagnostics') ?? null,
    hasStrong: response.querySelector('strong') !== null && (response.querySelector('strong')?.innerText ?? '') === '加粗生效',
    hasLink: response.querySelector('a[href="https://example.com/ok"]') !== null,
    hasClosingParagraph: text.includes(${JSON.stringify(FALLBACK_MARKERS.after)}),
    visibleRawUnknown: [...response.querySelectorAll('[data-iui-output="invalid"]')].some((node) => {
      const rect = node.getBoundingClientRect();
      return rect.height > 0 && (node.innerText ?? '').includes('<unknown-widget');
    }),
    literalUiFence: text.includes('\u0060\u0060\u0060iui'),
  };
})()`

async function run() {
  mkdirSync(OUT, { recursive: true })
  const env = environment()
  const token = loginUrl()
  env.dshHome = env.dshHome
  env.logPort = token.logPort
  const evidence = { label: LABEL, ok: false, startedAt: new Date().toISOString(), env, scenarios: {}, pageErrors: [], consoleErrors: [], checks }
  if (token.logPort !== new URL(BASE).port && String(token.logPort) !== new URL(BASE).port) {
    // 日志里的端口与 --base 不一致时以 --base 为准，但记录差异。
    evidence.env.logPortMismatch = { logPort: token.logPort, basePort: new URL(BASE).port }
  }

  const browser = await chromium.launch({ executablePath: CHROMIUM, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
  let page = null
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 1200 } })
    page = await context.newPage()
    let phase = 'boot'
    page.on('pageerror', (error) => evidence.pageErrors.push({ phase, text: String(error).slice(0, 400) }))
    page.on('console', (message) => { if (message.type() === 'error') evidence.consoleErrors.push({ phase, text: message.text().slice(0, 300) }) })
    await page.goto(token.url, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1800)
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(2200)
    await dismissStartupNotices(page)
    evidence.env.browserVersion = browser.version()

    if (SCENARIO_LIST.includes('mixed')) {
      phase = 'mixed'
      await newSession(page)
      check('mixed.composer.empty', await composerIsEmpty(page), 'empty composer before send', 'composer empty')
      await page.evaluate(TRACE_INSTALL)
      await sendPrompt(page, PROMPT_PREFIX + '[scenario:mixed]')
      const settled = await waitSettled(page, MIXED_MARKERS.tail)
      await sleep(900)
      const trace = await page.evaluate(TRACE_READ)
      const view = await page.evaluate(MIXED_SNAPSHOT)
      const errorsDuring = evidence.pageErrors.filter((entry) => entry.phase === 'mixed')
      evidence.scenarios.mixed = { settled: settled !== null && settled.streaming === false, trace, view }

      const roots = view.roots ?? []
      const beforeRoots = roots.filter((root) => root.rel === 'before').length
      const afterRoots = roots.filter((root) => root.rel === 'after').length
      const attrOk = roots.length > 0 && roots.every((root) => root.attr !== null)
      check('mixed.card.present', view.cardOk === true && view.cardCount === 1, '1 × [data-iui-output="ok"]', { cardOk: view.cardOk, cardCount: view.cardCount, format: view.cardFormat })
      check('mixed.segments.container', view.segmentContainerCount >= 1, '>=1 [data-miopiik-segments="block"]', view.segmentContainerCount)
      check('mixed.segments.roots.before', beforeRoots >= 1, '>=1 MarkdownText root before card', beforeRoots)
      check('mixed.segments.roots.after', afterRoots >= 1, '>=1 MarkdownText root after card', afterRoots)
      check('mixed.segments.roots.attr', attrOk, 'every root has data-text-interaction-source', { rootCount: roots.length, attrs: roots.map((root) => root.attr) })
      check('mixed.segments.count.match', view.segmentTextCount > 0 && roots.length === view.segmentTextCount, 'roots === text segments', { roots: roots.length, textSegments: view.segmentTextCount, missingRootSegments: view.missingRootSegments })
      const links = view.links ?? []
      const refA = links.filter((link) => link.href === 'https://example.com/a')
      const refB = links.filter((link) => link.href === 'https://example.com/b')
      check('mixed.refs.a.before', refA.some((link) => link.rel === 'before'), '[引用A] → <a href=.../a> before card', refA)
      check('mixed.refs.a.after', refA.some((link) => link.rel === 'after'), '[引用A] → <a href=.../a> after card', refA)
      check('mixed.refs.b.before', refB.some((link) => link.rel === 'before'), '[引用B] → <a href=.../b> before card', refB)
      check('mixed.refs.link.text', refA.some((link) => link.text === '引用A') && refB.some((link) => link.text === '引用B'), 'link texts 引用A/引用B', { refA: refA.map((l) => l.text), refB: refB.map((l) => l.text) })
      check('mixed.refs.no.literal', view.literalRefs?.['[refA]'] === false && view.literalRefs?.['[引用A][refA]'] === false, 'no literal reference syntax', view.literalRefs)
      const grafts = view.grafts ?? []
      check('mixed.badge.graft', grafts.some((graft) => graft.kind === 'badge' && graft.text.includes('完成')), 'data-miopiik-graft="badge" with 完成', grafts)
      const think = await exerciseThink(page)
      evidence.scenarios.mixed.think = think
      check('mixed.think.row', think.rows === 1 && think.hasDisclosure === true, '1 think row with disclosure row', { rows: think.rows, visible: think.visible, expandedProcess: think.expandedProcess, disclosure: think.disclosure })
      check('mixed.think.toggle', think.ariaBefore === 'false' && think.ariaExpanded === 'true' && think.ariaCollapsed === 'false', 'aria-expanded false→true→false', { before: think.ariaBefore, expanded: think.ariaExpanded, collapsed: think.ariaCollapsed })
      check('mixed.think.boundary', think.boundary?.rowCount === 1 && think.boundary?.groupPart === 'reasoning' && think.boundary?.disclosureRows === 1, 'single think row inside reasoning group with one disclosure row', think.boundary)
      const pres = view.pres ?? []
      const codePres = pres.filter((pre) => pre.hasCodeUi)
      check('mixed.code.kept', codePres.length >= 2, '>=2 pre blocks keep literal <ui fallback="code">', codePres.map((pre) => pre.text))
      check('mixed.code.no.card', pres.every((pre) => pre.hasCard === false), 'no card inside pre', pres.map((pre) => ({ text: pre.text, hasCard: pre.hasCard })))
      const samples = trace?.samples ?? []
      const streamingSamples = samples.filter((sample) => sample.streaming)
      const postCard = trace?.cardFirstSampleAt === null || trace?.cardFirstSampleAt === undefined ? [] : samples.slice(trace.cardFirstSampleAt)
      check('mixed.stream.trace', samples.length >= 3, '>=3 streaming samples', { samples: samples.length, streaming: streamingSamples.length })
      check('mixed.stream.card.while.streaming', streamingSamples.some((sample) => sample.hasCard), 'card seen during streaming', { cardFirstSampleAt: trace?.cardFirstSampleAt ?? null })
      check('mixed.stream.text.growth', postCard.length >= 2 && Math.max(...postCard.map((s) => s.textLen)) > Math.min(...postCard.map((s) => s.textLen)), 'text grows after card first seen', postCard.map((s) => s.textLen).slice(0, 12))
      check('mixed.stream.before.preserved', postCard.every((sample) => sample.hasBefore), 'before-card text present in every post-card sample', postCard.filter((s) => !s.hasBefore).length)
      check('mixed.stream.no.pageerror', errorsDuring.length === 0, '0 pageerror during streaming', errorsDuring)
      check('mixed.complete.text', view.markers?.before && view.markers?.afterRef && view.markers?.badgeText && view.markers?.tail, 'all markers in settled text', view.markers)
      await page.screenshot({ path: join(OUT, LABEL + '-mixed-settled.png'), fullPage: true })
      if (think.visible) await page.screenshot({ path: join(OUT, LABEL + '-mixed-think.png'), fullPage: true })
    }

    if (SCENARIO_LIST.includes('fallback')) {
      phase = 'fallback'
      await newSession(page)
      await sendPrompt(page, PROMPT_PREFIX + '[scenario:fallback]')
      const settled = await waitSettled(page, FALLBACK_MARKERS.after)
      await sleep(800)
      const view = await page.evaluate(FALLBACK_SNAPSHOT)
      const errorsDuring = evidence.pageErrors.filter((entry) => entry.phase === 'fallback')
      evidence.scenarios.fallback = { settled: settled !== null && settled.streaming === false, view }
      const degraded = view.invalidCard === true || view.embedFallback !== null
      check('fallback.degraded', degraded, '[data-iui-output="invalid"] or [data-miopiik-embed-fallback]', { invalidCard: view.invalidCard, embedFallback: view.embedFallback, diagnostics: view.diagnostics })
      check('fallback.no.ok.card', view.okCard === false, 'no [data-iui-output="ok"]', view.okCard)
      check('fallback.readable', (view.summaryText ?? '').includes(FALLBACK_MARKERS.fallbackText) && view.visibleRawUnknown === false, 'readable fallback text 降级示意, no raw <unknown-widget>', { summary: view.summaryText, visibleRawUnknown: view.visibleRawUnknown })
      check('fallback.markdown.normal', view.hasStrong === true && view.hasLink === true, 'strong 加粗生效 + normal link', { hasStrong: view.hasStrong, hasLink: view.hasLink })
      check('fallback.other.markdown', view.hasClosingParagraph === true, 'closing paragraph still rendered', view.hasClosingParagraph)
      check('fallback.no.pageerror', errorsDuring.length === 0, '0 pageerror in fallback scenario', errorsDuring)
      await page.screenshot({ path: join(OUT, LABEL + '-fallback-settled.png'), fullPage: true })
    }
  } finally {
    await browser.close().catch(() => {})
  }

  const failed = checks.filter((entry) => !entry.pass)
  evidence.ok = failed.length === 0
  evidence.finishedAt = new Date().toISOString()
  evidence.summary = { total: checks.length, passed: checks.length - failed.length, failed: failed.length, failedIds: failed.map((entry) => entry.id) }
  evidence.artifacts = {
    json: join(OUT, LABEL + '-markdown-compat.json'),
    screenshots: [
      join(OUT, LABEL + '-mixed-settled.png'),
      join(OUT, LABEL + '-mixed-think.png'),
      join(OUT, LABEL + '-fallback-settled.png'),
    ].filter((path) => existsSync(path)),
  }
  writeFileSync(evidence.artifacts.json, JSON.stringify(evidence, null, 2))
  writeFileSync(join(OUT, LABEL + '-markdown-compat-latest.json'), JSON.stringify(evidence, null, 2))
  console.log(JSON.stringify({
    ok: evidence.ok,
    label: LABEL,
    env: { dshVersion: env.dshVersion, uiChatInstallResolved: env.uiChatInstallResolved, uiChatInstallVersion: env.uiChatInstallVersion, uiChatIsFork: env.uiChatIsFork, uiChatUpstreamVersion: env.uiChatUpstreamVersion },
    summary: evidence.summary,
    failed: failed.map((entry) => ({ id: entry.id, expected: entry.expected, actual: entry.actual })),
    json: evidence.artifacts.json,
  }, null, 2))
  if (!evidence.ok) process.exitCode = 1
}

await run()
