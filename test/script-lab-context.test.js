import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { registerPanelContext } from '../pre-step.mjs'

let admit
registerPanelContext({ on(name, fn, options) {
  assert.equal(name, 'agent/pre-step')
  assert.equal(options.prepend, true)
  admit = (decision, aborted = false) => fn({ signal: { aborted } }, async () => decision)
} })
const ref = randomUUID()
const wire = data => '【IUI:v1:' + ref + '】' + JSON.stringify(data) + '\n'
const user = (text, kind = 'user') => ({ id: randomUUID(), role: 'user', source: { kind }, content: [{ type: 'text', text }] })
const enter = (...messages) => ({ kind: 'enter', startsRequestSeries: true, messages })

test('queued IUI submissions split in order without mutating the inbox or other context', async () => {
  const a = user(wire({ x: 1 }) + wire({ y: 2 }) + ' 第一个')
  const image = { type: 'image', data: 'sample' }
  a.content.push(image)
  const b = user('第二个 ' + wire({ x: 3 }).trimEnd())
  const time = user('clock', 'time-context')
  const input = enter(a, b, time)
  const result = await admit(input)
  const [first, one, second, two, clock] = result.messages
  assert.equal(result.startsRequestSeries, true)
  assert.deepEqual(first.content, [{ type: 'text', text: '第一个' }, image])
  assert.equal(first.id, a.id)
  assert.equal(second.content[0].text, '第二个')
  assert.equal(second.id, b.id)
  assert.equal(one.source.kind, 'iui-context')
  assert.equal(one.source.form, 'snapshot')
  assert.match(one.content[0].text, /"x":1.*"y":2/s)
  assert.match(two.content[0].text, /"x":3/)
  assert.notEqual(one.id, two.id)
  assert.equal(clock, time)
  assert.match(a.content[0].text, /IUI:v1/)
  assert.equal(await admit(result), result)
  assert.equal((await admit(input)).messages.length, 5)
})

test('ordinary turns, legacy drafts, cancellation, malformed and oversized references pass through', async () => {
  const input = enter(user('hello'), user('【IUI 页面数据】{"x":1}'), user(wire({ x: 1 }), 'runtime-context'),
    user(wire({ x: 'x'.repeat(1024) })), user(wire({ x: 1 }).replace('{', '[')), user(wire({ x: 1 }).repeat(300)))
  assert.equal(await admit(input), input)
  const reject = { kind: 'reject' }
  assert.equal(await admit(reject), reject)
  const cancelled = enter(user(wire({ x: 1 })))
  assert.equal(await admit(cancelled, true), cancelled)
  assert.equal((await admit(enter())).messages.length, 0)
})

test('chip-only input has a visible fallback and panel data cannot close its wrapper', async () => {
  const { messages } = await admit(enter(user(wire({ label: '</iui-context>' }))))
  assert.equal(messages[0].content[0].text, '[IUI]')
  assert.equal(messages[1].content[0].text.match(/<\/iui-context>/gu).length, 1)
})
