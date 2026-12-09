#!/usr/bin/env node
/**
 * 确定性假模型：OpenAI 兼容的 `/v1/chat/completions` SSE 服务，供隔离 DSH 的
 * MIO-57 / MIO-66 真实浏览器证据使用。
 *
 *   node tools/mock-openai-provider.mjs --port 3092
 *
 * 场景选择（优先级从高到低）：
 *   1. 请求的 messages 里出现 `[scenario:fallback]` / `SCENARIO=fallback` 标记；
 *   2. 请求 model 以 `-fallback` 结尾；
 *   3. 环境变量 MOCK_SCENARIO（默认 mixed）。
 *
 * 每个场景先流 reasoning_content（DeepSeek 风格 delta，触发原生思考折叠），
 * 再流正文 content；分块间隔由 MOCK_CHUNK_DELAY_MS 控制，便于浏览器抓流式中段。
 * 忽略请求内容（除场景标记外），不访问网络，deterministic。
 */
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const HOST = process.env.MOCK_HOST ?? '127.0.0.1'
const portArg = process.argv.indexOf('--port')
const PORT = Number(portArg >= 0 ? process.argv[portArg + 1] : (process.env.MOCK_PORT ?? 3092))
const CHUNK_DELAY_MS = Number(process.env.MOCK_CHUNK_DELAY_MS ?? 55)
const DEFAULT_SCENARIO = process.env.MOCK_SCENARIO ?? 'mixed'
const VERBOSE = process.env.MOCK_VERBOSE !== '0'

/** 四空格缩进代码块（必须精确：每行 4 个前导空格，且上下各一空行）。 */
const INDENTED_CODE = ['    <ui fallback="code">x</ui>']

/**
 * mixed：卡片前引用式链接 → 合法 iui 卡片 → 卡片后引用定义 + 行内 token +
 * 四空格缩进代码块 + ```js 围栏（后两者里的 <ui> 必须保持代码，不渲染卡片）。
 */
const MIXED = [
  '先说结论，再看示意。',
  '',
  '引用前置：[引用A][refA] 与 [引用B][refB] 都在卡片之前。',
  '',
  '```iui',
  '<ui fallback="示意"><text>卡片内容</text></ui>',
  '```',
  '',
  '卡片后再次引用：[引用A][refA]，行内标记示例：{{badge:success:完成}}',
  '',
  '卡片之后的引用定义：',
  '',
  '[refA]: https://example.com/a',
  '[refB]: https://example.com/b "B"',
  '',
  '四空格缩进代码块（应保持代码，不渲染卡片）：',
  '',
  ...INDENTED_CODE,
  '',
  '普通 js 围栏（同样应保持代码）：',
  '',
  '```js',
  'const demo = \'<ui fallback="code">x</ui>\'',
  '```',
].join('\n')

/** fallback：```iui 内是未知标签，渲染层必须降级为可读文本且不抛 pageerror。 */
const FALLBACK = [
  '这段 Markdown 应保持正常：**加粗生效**，[普通链接](https://example.com/ok) 可点击。',
  '',
  '```iui',
  '<ui fallback="降级示意"><unknown-widget name="坏结构"/></ui>',
  '```',
  '',
  '结尾普通段落仍应渲染。',
].join('\n')

export const SCENARIOS = {
  mixed: {
    model: 'mock-stream-1',
    reasoning: '思考中：用户要一个混排示例。先给出引用式链接，再放 iui 卡片，最后补引用定义。核对围栏与四空格缩进代码块里的 <ui> 不能变成卡片。',
    content: MIXED,
  },
  fallback: {
    model: 'mock-stream-1',
    reasoning: '思考中：用户要看非法 iui 的降级。构造未知标签，确认只降级这一段，其他 Markdown 不受影响。',
    content: FALLBACK,
  },
}

/** 把文本按码点切成小块；不切断代理对，便于浏览器观察到细粒度流式。 */
function chunkText(text, size = 9) {
  const points = Array.from(text)
  const parts = []
  for (let index = 0; index < points.length; index += size) {
    parts.push(points.slice(index, index + size).join(''))
  }
  return parts
}

/** 从请求体里挑场景：显式标记优先生效，其次 model 后缀，最后环境变量。 */
export function pickScenario(body, fallbackScenario = DEFAULT_SCENARIO) {
  const messages = Array.isArray(body?.messages) ? body.messages : []
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    const text = typeof message?.content === 'string'
      ? message.content
      : Array.isArray(message?.content)
        ? message.content.map((part) => (typeof part?.text === 'string' ? part.text : '')).join(' ')
        : ''
    const match = /\[scenario:(mixed|fallback)\]|\bSCENARIO=(mixed|fallback)\b/iu.exec(text)
    if (match !== null) return match[1] ?? match[2]
  }
  const model = typeof body?.model === 'string' ? body.model : ''
  if (model.endsWith('-fallback') && Object.hasOwn(SCENARIOS, 'fallback')) return 'fallback'
  return Object.hasOwn(SCENARIOS, fallbackScenario) ? fallbackScenario : 'mixed'
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function json(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) })
  res.end(body)
}

function completionId() {
  return 'chatcmpl-mock-' + Date.now().toString(36)
}

function sseFrame(id, model, delta, extra = {}) {
  return 'data: ' + JSON.stringify({
    id,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, delta, finish_reason: extra.finishReason ?? null }],
    ...(extra.usage === undefined ? {} : { usage: extra.usage }),
  }) + '\n\n'
}

/** 非流式回退（少数客户端会发 stream:false）。 */
function completeJson(res, body, scenarioName) {
  const scenario = SCENARIOS[scenarioName]
  const data = {
    id: completionId(),
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: typeof body?.model === 'string' ? body.model : scenario.model,
    choices: [{
      index: 0,
      message: { role: 'assistant', content: scenario.content, reasoning_content: scenario.reasoning },
      finish_reason: 'stop',
    }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  }
  json(res, 200, data)
}

/**
 * 逐块写 SSE。注意：服务端 IncomingMessage 的 'close' 表示**请求体读完**，不是客户端断开，
 * 不能拿它当 abort 信号（否则响应会半途而废且永不 end()，客户端会一直等流结束）。
 * 客户端提前断开表现为 res 的 close 且 writableEnded 为 false；这里只据此停写，并保证 end()。
 */
async function streamCompletion(req, res, body, scenarioName, chunkDelayMs) {
  const scenario = SCENARIOS[scenarioName]
  const model = typeof body?.model === 'string' ? body.model : scenario.model
  const id = completionId()
  let aborted = false
  res.on('close', () => { if (!res.writableEnded) aborted = true })
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  })
  const write = (frame) => {
    if (aborted || res.destroyed || res.writableEnded) return false
    res.write(frame)
    return true
  }
  try {
    write(sseFrame(id, model, { role: 'assistant', content: '' }))
    for (const piece of chunkText(scenario.reasoning)) {
      if (!write(sseFrame(id, model, { reasoning_content: piece }))) return
      await sleep(chunkDelayMs)
    }
    for (const piece of chunkText(scenario.content)) {
      if (!write(sseFrame(id, model, { content: piece }))) return
      await sleep(chunkDelayMs)
    }
    write(sseFrame(id, model, {}, { finishReason: 'stop', usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }))
    write('data: [DONE]\n\n')
  } finally {
    if (!res.writableEnded && !res.destroyed) res.end()
    if (VERBOSE) process.stderr.write('mock: stream ' + (aborted ? 'aborted' : 'done') + ' scenario=' + scenarioName + '\n')
  }
}

export function startMockServer(options = {}) {
  const port = options.port ?? PORT
  const host = options.host ?? HOST
  const chunkDelayMs = options.chunkDelayMs ?? CHUNK_DELAY_MS
  const defaultScenario = options.defaultScenario ?? DEFAULT_SCENARIO
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://' + (req.headers.host ?? host))
    if (req.method === 'GET' && (url.pathname === '/health' || url.pathname === '/')) {
      json(res, 200, { ok: true, defaultScenario, scenarios: Object.keys(SCENARIOS), chunkDelayMs })
      return
    }
    if (req.method === 'GET' && url.pathname === '/v1/models') {
      json(res, 200, {
        object: 'list',
        data: [
          { id: 'mock-stream-1', object: 'model', created: 0, owned_by: 'mock' },
          { id: 'mock-stream-1-fallback', object: 'model', created: 0, owned_by: 'mock' },
        ],
      })
      return
    }
    if (req.method !== 'POST' || (url.pathname !== '/v1/chat/completions' && url.pathname !== '/chat/completions')) {
      json(res, 404, { error: { message: 'mock provider: unsupported ' + req.method + ' ' + url.pathname } })
      return
    }

    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      let body = {}
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      } catch {
        json(res, 400, { error: { message: 'mock provider: invalid JSON body' } })
        return
      }
      const scenarioName = pickScenario(body, defaultScenario)
      if (VERBOSE) {
        process.stderr.write('mock: chat/completions scenario=' + scenarioName + ' model=' + JSON.stringify(body.model) + ' stream=' + String(body.stream) + '\n')
      }
      if (body.stream === false) {
        completeJson(res, body, scenarioName)
        return
      }
      streamCompletion(req, res, body, scenarioName, chunkDelayMs).catch((error) => {
        process.stderr.write('mock: stream failed: ' + String(error?.stack ?? error) + '\n')
        if (!res.destroyed) res.destroy()
      })
    })
    req.on('error', () => { if (!res.destroyed) res.destroy() })
  })
  const ready = new Promise((resolveReady, rejectReady) => {
    server.once('error', rejectReady)
    server.listen(port, host, () => {
      const address = server.address()
      resolveReady({ server, url: 'http://' + host + ':' + address.port + '/v1', port: address.port })
    })
  })
  return {
    server,
    ready,
    close: () => new Promise((resolveClose) => server.close(() => resolveClose())),
  }
}

const invokedDirectly = process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url
if (invokedDirectly) {
  const { ready, server } = startMockServer()
  const { url } = await ready
  process.stdout.write('mock-openai-provider listening on ' + url + ' (default scenario: ' + DEFAULT_SCENARIO + ', chunk delay ' + CHUNK_DELAY_MS + 'ms)\n')
  const shutdown = () => {
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 1000).unref()
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}
