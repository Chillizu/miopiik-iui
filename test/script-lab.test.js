import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyScriptLab } from '../tools/script-lab/prompt.mjs'
import { scriptFragment } from '../tools/script-lab/replay.mjs'

test('离线实验仅接受显式、唯一、完整且有预算的 iui-js 消息片段', () => {
  const sample = '```iui-js\n<script>1</script>\n```'
  assert.equal(scriptFragment('正文\n' + sample), '<script>1</script>')
  for (const bad of [sample.slice(0, -1), sample + '\n' + sample, sample.replace('iui-js', 'html'),
    sample.replace('iui-js', 'iui'), sample.replace('<script>1</script>', ''), sample.replace('1', '洪'.repeat(22000))]) {
    assert.throws(() => scriptFragment(bad))
  }
})

test('离线脚本能力只对独立试验声明，不进入客户端和 npm 包', () => {
  const sections = []
  applyScriptLab({ inject(names, callback) {
    assert.deepEqual(names, ['systemPrompt'])
    callback({ systemPrompt: { section: value => sections.push(value) } })
  } })
  assert.equal(sections.length, 1)
  assert.match(sections[0].text(), /iui-js 围栏/u)
  assert.match(sections[0].text(), /普通 html 仍禁用脚本/u)
  const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8')
  assert.doesNotMatch(read('client.js'), /iui-js|sandbox:\s*['"]allow-scripts/u)
  assert.ok(!JSON.parse(read('package.json')).files.some(name => name === 'tools' || name === 'tools/' || name.startsWith('tools/script-lab')))
})

test('试验的篇幅建议可单独比较，不影响常驻指引', () => {
  const prompt = brief => {
    let text
    applyScriptLab({ inject(names, register) {
      register({ systemPrompt: { section(value) { text = value.text() } } })
    } }, { brief })
    return text
  }
  assert.doesNotMatch(prompt(false), /2500 字符/u)
  assert.match(prompt(true), /2500 字符/u)
  assert.ok(prompt(true).startsWith(prompt(false)))
})
