function MigrationSettings() {
  const [result, setResult] = React.useState(null)
  const [status, setStatus] = React.useState('')
  const pending = React.useRef(null)
  React.useEffect(() => () => pending.current?.abort(), [])
  async function scan() {
    if (pending.current) return pending.current.abort()
    const controller = new AbortController()
    pending.current = controller
    setStatus('正在扫描…')
    setResult(null)
    try {
      const response = await fetch('api/miopiik-iui/migration', {
        method: 'POST', headers: { 'x-iui-action': 'export' }, mode: 'same-origin',
        signal: controller.signal, redirect: 'error',
      })
      if (!response.ok) {
        setStatus(response.status === 413 ? '副本超过 16 MiB，请分批使用离线工具。' :
          response.status === 409 ? '已有扫描正在进行。' : '扫描失败，请检查 DSH 服务后重试。')
        return
      }
      const data = await response.json()
      setResult(data)
      setStatus('已读 ' + data.scanned + ' 个会话 · 转换 ' + data.converted + ' 项 · 待复核 ' + data.review + ' 项 · 读取失败 ' + data.failed + ' 个')
    } catch {
      setStatus(controller.signal.aborted ? '已取消' : '扫描失败，请重试。')
    } finally {
      pending.current = null
    }
  }
  function download() {
    const text = result.copies.map(copy => {
      const title = '## ' + copy.id + (copy.message ? ' / ' + copy.message : '')
      if (copy.error) return title + '\n\n' + copy.error
      const notes = copy.report.map(r => '- 原文第 ' + r.line + ' 行 · ' +
        (r.status === 'review' ? '待复核 · ' : '') + r.reason).join('\n')
      return title + '\n\n' + notes + '\n\n' + copy.markdown
    }).join('\n\n---\n\n')
    const link = document.createElement('a')
    link.download = 'IUI-migration.md'
    link.href = URL.createObjectURL(new Blob(['# IUI 迁移副本\n\n', status, '\n\n', text], {type:'text/markdown;charset=utf-8'}))
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }
  const button = (label, onClick) => h('button', { type: 'button', onClick,
    style: { cursor: 'pointer', font: 'inherit', color: C.brand, background: 'transparent', padding: '4px 0', border: 0 } }, label)
  return h('details', { 'data-iui-migration': '', style: { fontSize: 13 } },
    h('summary', { style: { cursor: 'pointer' } }, '迁移旧版 IUI'),
    h('p', { style: IUI_PAGE.hint }, '只读扫描全部可访问会话，导出含旧标记的助手回复和复核清单。副本可能含敏感信息。不会修改历史消息、执行脚本或调用模型。'),
    button(pending.current ? '取消扫描' : '扫描并转换', scan),
    status && h('p', {role:'status',style:IUI_PAGE.hint},status),
    result?.copies.length > 0 && button('下载 Markdown 副本', download))
}
