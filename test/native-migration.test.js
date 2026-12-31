import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { migrate } from '../tools/migrate-iui.mjs'
import { stage } from '../tools/script-lab/stage.mjs'
import { IUI_PROMPT_EXAMPLES } from '../examples.js'

test('迁移矩阵课件只改围栏，二次执行无变化，外层示例保持原样', () => {
  const input = readFileSync(new URL('../tools/script-lab/examples/flash-matrix.md', import.meta.url), 'utf8')
  const result = migrate(input)
  assert.equal(result.markdown, input.replace('iui-js', 'html'))
  assert.deepEqual(migrate(result.markdown), { markdown: result.markdown, report: [] })
  const example = '~~~~text\n' + input + '\n~~~~'
  assert.equal(migrate(example).markdown, example)
})

test('旧结构只产生转义的静态 HTML，未支持的交互原样保留并列出行号', () => {
  const input = '```iui\n<ui><text text="&lt;script&gt;1&lt;/script&gt;"/></ui>\n```'
  const result = migrate(input)
  assert.match(result.markdown, /^```html\n<p>&lt;script&gt;1&lt;\/script&gt;<\/p>/u)
  const samples = IUI_PROMPT_EXAMPLES.map(migrate)
  assert.equal(samples.filter(s => s.report[0].status === 'static').length, 3)
  samples.forEach((sample, i) => {
    if (sample.report[0].status !== 'review') return
    assert.equal(sample.markdown, IUI_PROMPT_EXAMPLES[i])
    assert.equal(sample.report[0].line, 3)
  })
  const binding = '```html\n<mi-value expr="$state.x"></mi-value>\n```'
  assert.equal(migrate(binding).report[0].status, 'review')
  assert.equal(migrate(binding).markdown, binding)
  assert.equal(migrate('<mi-meter value="42"></mi-meter>').markdown, '42\\%')
})

test('新版宿主独立加载，不携带旧样本、语法手册及旧渲染器', async t => {
  const root = mkdtempSync(join(tmpdir(), 'native-stage-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'plugin')
  stage(dir)
  for (const name of ['base.js', 'examples.js']) assert.equal(existsSync(join(dir, name)), false)
  const host = await import(pathToFileURL(join(dir, 'index.js')))
  assert.equal(typeof host.Config, 'function')
  assert.equal(typeof host.apply, 'function')
  for (const file of ['index.js', 'presentation.js', 'prompt.mjs', 'client.js']) {
    assert.doesNotMatch(readFileSync(join(dir, file), 'utf8'), /miopiik-iui-syntax|mi-calc|mi-slider|mi-diagram|renderIuiFence|iui-js/u)
  }
})
