import test from 'node:test'
import assert from 'node:assert/strict'
import { scanSessions, registerMigration } from '../migration.mjs'

const controller = new AbortController()
const message = text => ({
  type: 'assistant/message', surfaceOp: 'append',
  data: {message: {id: 'm', content: [{type:'reasoning', text:'private'}, {type:'text', text}]}}
})
const query = {
  async listSessions() { return ['one','two'].map(id => ({header:{id}})) },
  async readSession(id) {
    if (id === 'two') throw Error('private')
    return {events:[
      { ...message('private'),type:'user/message' },
      { ...message('<mi-tag>private</mi-tag>'),surfaceOp:'replace' },
      message('unrelated'),
      message('```iui-js\n<script>throw Error()</script>\n```'),
      message('<mi-meter value="23"></mi-meter>'),
      message('```html\n<mi-value expr="$state.x"></mi-value>\n```'),
    ]}
  },
}

test('按需迁移仅导出命中旧语法的助手回复，跳过推理、用户文字与替换记录', async () => {
  const first = await scanSessions(query, controller.signal)
  assert.deepEqual(await scanSessions(query, controller.signal), first)
  assert.deepEqual([first.scanned,first.failed,first.converted,first.review], [1,1,2,1])
  assert.match(first.copies[0].markdown, /^```html/)
  assert.doesNotMatch(JSON.stringify(first), /private|unrelated/)
  await assert.rejects(scanSessions(query, AbortSignal.abort()), { name: 'AbortError' })
})

test('迁移拒绝跨站和无操作标记的请求，导出响应不缓存', async () => {
  let route
  registerMigration({inject(_,fn){ fn({connection:{fetch:{register(r){route=r}}},sessionQuery:query}) }})
  const post = headers => route.fetch(new Request('http://localhost' + route.path, {method:'POST',headers}))
  assert.deepEqual(route.methods,['POST'])
  assert.equal((await post({})).status,403)
  const headers = {'x-iui-action':'export'}
  assert.equal((await post({...headers, 'sec-fetch-site':'cross-site'})).status,403)
  const [ok,busy] = await Promise.all([post(headers),post(headers)])
  assert.equal(busy.status,409)
  assert.equal(ok.headers.get('cache-control'),'no-store')
  assert.equal((await ok.json()).converted,2)
})

test('历史显示只索引成功转换的片段，保留轮次、步骤和原文', async () => {
  const event = message([
    '```iui', '<ui><text text="测试"/></ui>', '```',
    '```iui-js', '<script>1</script>', '```',
    '```iui', '<invalid/>', '```',
    '<mi-meter value="23"></mi-meter>',
  ].join('\r\n'))
  Object.assign(event.data, {turn: 3, step: 12})
  const { copies, review } = await scanSessions({
    listSessions: async () => [{header:{id:'s'}}],
    readSession: async () => ({events:[event]}),
  }, controller.signal)
  assert.equal(review, 1)
  const { id, turn, step, fragments } = copies[0]
  assert.deepEqual([id, turn, step], ['s', 3, 12])
  assert.deepEqual(fragments, [
    {lang:'iui', source:'<ui><text text="测试"/></ui>', value:'<p>测试</p>'},
    {lang:'iui-js', source:'<script>1</script>'},
    {lang:'inline', source:'<mi-meter value="23"></mi-meter>', value:'23%'},
  ])
})
