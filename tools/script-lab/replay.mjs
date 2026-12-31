#!/usr/bin/env node
// Outside the DSH client and npm package. Only run reviewed, synthetic demos.
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadPlaywright, DSH_DIR } from '../dev-env.mjs'
import { fencedBlocks } from '../../test/helpers/fences.js'

const launcher = fileURLToPath(new URL('./chromium.sh', import.meta.url))
const themeDir = join(DSH_DIR, 'node_modules/@deepseek-ai/dsh-client-ui-theme/src/styles')
const browserSource = 'const extraThemeCss = () => \'\';\n' + ['../../shared/lucide-data.js', '../../shared/range.js', '../../shared/icons.js', '../../shared/native-inline.js', '../../shared/frame-theme.js', 'snapshot.js', 'bridge.js', 'recover.js']
  .map(path => readFileSync(new URL(path, import.meta.url), 'utf8')
    .replace(/^import .*$/gmu, '').replace(/^export /gmu, '')).join('\n')

export function scriptFragment(markdown) {
  const blocks = fencedBlocks(markdown).filter(block => block.lang === 'html')
  if (blocks.length !== 1 || !blocks[0].raw.trim()) throw new Error('需要一个完整、非空的 html 围栏')
  if (Buffer.byteLength(blocks[0].raw) > 65536) throw new Error('试验片段超过 64 KiB')
  return blocks[0].raw
}

// Instantiate a fresh browser, profile, network namespace and document per sample.
// The Playwright pipe is for tests only. Record requests in memory without touching DSH or the clipboard.
export async function replay(markdown, inspect, { width = 640, height = 720, dark = false } = {}) {
  const raw = scriptFragment(markdown)
  const browser = await loadPlaywright().chromium.launch({
    executablePath: launcher, chromiumSandbox: true, timeout: 10000,
    env: { TMPDIR: '/tmp' },
  })
  try {
    const context = await browser.newContext({
      viewport: { width, height }, offline: true, acceptDownloads: false,
      colorScheme: dark ? 'dark' : 'light',
    })
    await context.route('**/*', route => route.abort())
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', e => errors.push(e.message.slice(0, 300)))
    // Only the empty trusted shell sees the local token sheets. The child receives
    // resolved values, exactly as in the regular script-free HTML renderer.
    await page.route('https://iui.invalid/', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><body style="margin:0"></body>',
    }), { times: 1 })
    await page.goto('https://iui.invalid/')
    for (const name of ['base.css', 'design-platform.css', 'gradient-shadow-text.css']) {
      await page.addStyleTag({ content: readFileSync(join(themeDir, name), 'utf8') })
    }
    await page.addScriptTag({ content: browserSource })
    await page.evaluate(({ raw, dark }) => {
      if (!needsScriptPanel(raw)) throw new Error('静态 HTML 不进入脚本回放')
      document.body.toggleAttribute('data-ds-dark-theme', dark)
      window.requests = []
      window.stopSample = mountScript(document.body, raw,
        () => framePresetCss(readHostTheme(document)),
        request => { if (request.kind === 'context') window.panelContext = request.text; else window.requests.push(request) }, message => { throw new Error(message) })
    }, { raw, dark })
    const frame = page.frameLocator('iframe')
    await page.locator('iframe[data-iui-ready]').waitFor()
    const result = await inspect({ page, frame })
    if (errors.length) throw new Error(JSON.stringify(errors))
    return result
  } finally {
    await browser.close()
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , file, png, mode] = process.argv
  if (!file || !png || (mode && mode !== '--dark')) {
    throw new Error('Usage: node tools/script-lab/replay.mjs input.md output.png [--dark]')
  }
  const screenshot = await replay(readFileSync(file, 'utf8'), async ({ page }) => {
    await page.waitForTimeout(900)
    return page.screenshot()
  }, { dark: mode === '--dark' })
  writeFileSync(png, screenshot, { flag: 'wx' })
}
