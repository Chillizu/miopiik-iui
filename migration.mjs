// Read-only, on demand. No writes to the session log or access to model providers.
const marker = /(?:^[ ]{0,3}(?:`{3,}|~{3,})\s*iui(?:-js)?\s*$|<mi-(?!icon\b)|\smi-[\w-]+\s*=|\bmi-(?:flow|badge|metric|callout|progress|divider)\b)/imu
const limit = 16 * 1024 * 1024

export async function scanSessions(query, signal) {
  const { migrate } = await import('./tools/migrate-iui.mjs')
  const records = await query.listSessions(signal)
  const result = { scanned: 0, failed: 0, converted: 0, review: 0, copies: [] }
  let bytes = 0
  for (const { header } of records) {
    signal.throwIfAborted()
    const id = header.id
    let snapshot
    try {
      snapshot = await query.readSession(id)
    } catch {
      signal.throwIfAborted()
      result.failed++
      result.copies.push({ id, error: '会话无法读取' })
      continue
    }
    result.scanned++
    for (const event of snapshot.events) {
      if (event.type !== 'assistant/message' || event.surfaceOp !== 'append') continue
      const message = event.data.message
      const text = message.content.filter(b => b.type === 'text').map(b => b.text).join('\n')
      if (!marker.test(text)) continue
      const key = { id, message: message.id }
      if (text.length > 524288) {
        result.review++
        result.copies.push({ ...key, error: '回复过大，请单独导出' })
        continue
      }
      const fragments = []
      let copy
      try {
        copy = migrate(text, { fragments })
        if (fragments.length) Object.assign(copy, { turn: event.data.turn, step: event.data.step, fragments })
      } catch {
        result.review++
        result.copies.push({ ...key, error: '无法转换，请单独导出' })
        continue
      }
      if (!copy.report.length) continue
      bytes += Buffer.byteLength(JSON.stringify(copy))
      if (bytes > limit) throw new RangeError('Migration size limit')
      for (const item of copy.report) {
        if (item.status === 'review') result.review++
        else result.converted++
      }
      result.copies.push({ ...key, ...copy })
    }
    if (result.scanned % 10 === 0) await new Promise(resolve => setImmediate(resolve))
  }
  return result
}

export function registerMigration(ctx) {
  let running = false
  ctx.inject(['connection', 'sessionQuery'], scope => {
    scope.connection.fetch.register({
      path: '/api/miopiik-iui/migration', methods: ['POST'], requestBody: 'buffered',
      async fetch(request) {
        if (request.headers.get('x-iui-action') !== 'export' ||
            !['same-origin', null].includes(request.headers.get('sec-fetch-site'))) return new Response(null, { status: 403 })
        if (running) return new Response(null, { status: 409 })
        running = true
        try {
          const result = await scanSessions(scope.sessionQuery, request.signal)
          return Response.json(result, { headers: { 'cache-control': 'no-store' } })
        } catch (e) {
          return new Response(null, { status: e instanceof RangeError ? 413 : 500 })
        } finally {
          running = false
        }
      },
    })
  })
}
