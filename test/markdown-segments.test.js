import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { hasTrustedMarkup, splitStreamingFence, splitTrustedBlocks, splitTrustedMarkdown } from '../shared/markdown-segments.js'
import { forkDir } from '../tools/fork-chat-embeds.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
// fork 是生成物（.gitignore），干净 clone / CI 里不存在；存在时才校验补丁对齐。
const forkClient = join(forkDir, 'lib', 'client.js')

test('纯 Markdown 不切分：没有受信标记时与原生完全一致', () => {
  const md = '**加粗** 与 [链接](https://example.com) 还有 `代码`。'
  assert.equal(hasTrustedMarkup(md), false)
  assert.deepEqual(splitTrustedMarkdown(md), [{ kind: 'text', text: md }])
})

test('行内 token：文字与 badge/icon 顺序保留（同一行混排）', () => {
  const parts = splitTrustedMarkdown('新版正文 {{badge:success:已实现}}，折叠 {{badge:warning:待修复}} 见 {{icon:check}}。')
  assert.deepEqual(parts.map((p) => p.kind), ['text', 'inline', 'text', 'inline', 'text', 'inline', 'text'])
  assert.equal(parts[0].text, '新版正文 ')
  assert.deepEqual(parts[1].node, { type: 'badge', props: { tone: 'success', text: '已实现' } })
  assert.equal(parts[3].node.props.tone, 'warning')
  assert.equal(parts[5].node.type, 'icon')
})

test('块级围栏：iui fence 单独成段，前后文字保持原样', () => {
  const md = '前文\n```iui\n<ui fallback="f"><text>hi</text></ui>\n```\n后文'
  const parts = splitTrustedMarkdown(md)
  assert.deepEqual(parts.map((p) => p.kind), ['text', 'block', 'text'])
  assert.match(parts[1].raw, /<ui fallback="f">/)
})

test('未闭合围栏/非法 token 原样保留，绝不吞内容', () => {
  const partial = '半截 ```iui\n<ui fallback="f">'
  assert.deepEqual(splitTrustedMarkdown(partial), [{ kind: 'text', text: partial }])
  const bad = '{{badge:}} 与 {{unknown:1}}'
  const parts = splitTrustedMarkdown(bad)
  assert.deepEqual(parts, [{ kind: 'text', text: bad }])
})

test('中文与嵌套链接文本不被破坏；HTML 不被解析', () => {
  const md = '见 [文档](https://example.com)，{{badge:neutral:新}} <script>alert(1)</script>'
  const parts = splitTrustedMarkdown(md)
  const text = parts.filter((p) => p.kind === 'text').map((p) => p.text).join('')
  assert.ok(text.includes('[文档](https://example.com)'))
  assert.ok(text.includes('<script>alert(1)</script>'), 'HTML 应原样交给 Markdown 渲染（不会被执行）')
  assert.equal(parts.filter((p) => p.kind === 'inline').length, 1)
})

test('fork 补丁与当前上游对齐，安装后默认开启，明确关闭时回原生', {
  skip: existsSync(forkClient) ? false : '未生成 upstream fork（gitignore 生成物），跳过补丁对齐检查',
}, (t) => {
  const out = execFileSync(process.execPath, ['tools/fork-chat-embeds.mjs', '--check'], { cwd: root, encoding: 'utf8' })
  if (!/一致/u.test(out)) {
    t.skip(`无法在当前环境校验 fork 对齐：${out.trim()}`)
    return
  }
  const forked = readFileSync(forkClient, 'utf8')
  // 挂钩必须存在，且显式关闭时恢复原生 Markdown；try/catch 确保局部降级。
  assert.match(forked, /__miopiikMarkdownEmbeds/u)
  assert.match(forked, /miopiik\.markdownEmbeds"\) === "0"\) return false/u)
  assert.match(forked, /data-miopiik-embed-fallback/u)
  // L-11：行内 token 改为原生先渲染后 DOM 嫁接；流式围栏有专门路由
  assert.match(forked, /MiopiikGraftText/u)
  assert.match(forked, /includeOpenIui/u)
  // F-42：```html 沙箱文档通道经 lang 分支进 renderHtmlBlock
  assert.match(forked, /renderHtmlBlock/u)
  // 原生 ReasoningRow 仍在（没有被我们替换）
  assert.match(forked, /function ReasoningRow/u)
  assert.match(forked, /case "reasoning":/u)
})

test('客户端只注册注册表，不在未打补丁的宿主里做任何替换', async () => {
  const { readFileSync } = await import('node:fs')
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(client, /globalThis\.__miopiikMarkdownEmbeds/u)
  // 不再依赖 assistant-step 接管来渲染 iui：注册表与 IuiSheet 解耦
  assert.match(client, /renderBlock: \(raw\) =>/u)
})

test('容错：模型漏写围栏时，行首裸 <ui>…</ui> 仍按受控 ML 成为块级片段', () => {
  const parts = splitTrustedMarkdown('说明文字。\n\n<ui title="概览" fallback="f"><row><metric label="a" value="1"/></row></ui>\n\n后文。')
  assert.deepEqual(parts.map((part) => part.kind), ['text', 'block', 'text'])
  assert.equal(parts[1].lang, 'ml-bare')
  assert.match(parts[1].raw, /^<ui title="概览"/u)
})

test('容错不越界：代码围栏或行内代码里的 <ui> 不得被当成组件', () => {
  const fenced = splitTrustedMarkdown('示例：\n```js\nconst x = "<ui title=\\"a\\"></ui>"\n```\n结束')
  assert.equal(fenced.some((part) => part.kind === 'block'), false)
  const inline = splitTrustedMarkdown('提到行内代码 `<ui title="a"></ui>` 时不应渲染。')
  assert.equal(inline.some((part) => part.kind === 'block'), false)
})

test('外层 Markdown 围栏完整保留内部 IUI 示例，包括未闭合的示例', () => {
  const example = '```iui\n<ui fallback="示例"></ui>\n```\n{{badge:success:示例}}'
  for (const source of [
    `前文\n\n\`\`\`\`md\n${example}\n\`\`\`\`\n\n后文`,
    `前文\n\n~~~markdown 示例\n${example}\n~~~~\n\n后文`,
    `前文\n\n\`\`\`javascript 参考\n<ui fallback="示例"></ui>\n{{icon:check}}\n\`\`\`\n\n后文`,
    '```md\n说明\n```iui\n<ui fallback="流式示例">',
    '~~~~md\n说明\n~~~\n```iui\n<ui fallback="流式示例">',
    '```iui\n<ui fallback="未闭合">{{badge:success:尚未定稿}}',
  ]) {
    assert.deepEqual(splitTrustedMarkdown(source), [{ kind: 'text', text: source }])
    assert.deepEqual(splitTrustedBlocks(source), [{ kind: 'text', text: source }])
    assert.equal(hasTrustedMarkup(source), false)
  }
  for (const outer of ['````md', '~~~md', '```text']) {
    const source = outer + '\n```iui\n<ui fallback="流式示例">'
    assert.deepEqual(splitStreamingFence(source), { pre: source, live: '', hasOpen: false })
  }
})

test('定稿围栏与代码示例之后，只有尾部未闭合的真 IUI 参与流式切分', () => {
  const pre = '前文\r\n```iui\r\n<ui>一</ui>\r\n````\r\n\r\n~~~~md\r\n```iui\r\n<ui>举例</ui>\r\n~~~\r\n~~~~~\r\n\r\n'
  const live = '<ui>二'
  const source = `${pre}   \`\`\`iui\r\n${live}`
  const stream = splitStreamingFence(source)
  assert.deepEqual(stream, { pre, live, hasOpen: true })
  const earlier = splitTrustedBlocks(stream.pre)
  assert.deepEqual(earlier.map((part) => part.kind), ['text', 'block', 'text'])
  assert.equal(earlier[1].raw, '<ui>一</ui>\r\n')
  assert.match(earlier[2].text, /<ui>举例<\/ui>/u)

  const closed = `${source}</ui>\r\n   \`\`\`\r\n收尾`
  const blocks = splitTrustedBlocks(closed).filter((part) => part.kind === 'block')
  assert.deepEqual(blocks.map((part) => part.raw), ['<ui>一</ui>\r\n', '<ui>二</ui>\r\n'])
  assert.equal(splitStreamingFence(closed).hasOpen, false)
})

test('容错仍受安全边界：裸 <ui> 解析失败时渲染层回退为文本（切分器不吞内容）', () => {
  const parts = splitTrustedMarkdown('<ui title="坏" fallback="f"><script>alert(1)</script></ui>')
  assert.equal(parts[0].kind, 'block')
  // 内容原样交给受信解析器；不会有任何 HTML/脚本执行路径
  assert.match(parts[0].raw, /script/u)
})

test('流式围栏切分：识别尾部未闭合的 iui 围栏，已闭合的不算', () => {
  // 没有围栏：整段是 pre
  assert.deepEqual(splitStreamingFence('普通回复文字'), { pre: '普通回复文字', live: '', hasOpen: false })
  // 已闭合：不流式
  const closed = '前言\n```iui\n<ui fallback="f"><metric label="A" value="1"/></ui>\n```\n'
  assert.equal(splitStreamingFence(closed).hasOpen, false)
  // 流式中：pre 是围栏之前的文本，live 是围栏内已到达的部分
  const open = '前言\n```iui\n<ui title="流式" fallback="f"><metric label="A" value'
  const split = splitStreamingFence(open)
  assert.equal(split.hasOpen, true)
  assert.equal(split.pre, '前言\n')
  assert.match(split.live, /^<ui title="流式"/u)
  // 多个围栏时只认最后一个
  const two = '```iui\n<ui>1</ui>\n```\n中段\n```iui\n<ui>2</u'
  const split2 = splitStreamingFence(two)
  assert.equal(split2.hasOpen, true)
  assert.match(split2.pre, /中段\n$/u)
  assert.match(split2.live, /^<ui>2<\/u$/u)
})

test('流式围栏切分：闭栏 ``` 之后视为已完成（即使后面还有文字）', () => {
  const done = '```iui\n<ui>ok</ui>\n```\n收尾文字'
  assert.equal(splitStreamingFence(done).hasOpen, false)
})

test('块级专用切分：行内 token 保持字面量留在文本段（交给 DOM 嫁接），围栏照常成块', () => {
  const md = '状态 {{badge:success:完成}}。\n```iui\n<ui fallback="f"><metric label="A" value="1"/></ui>\n```\n收尾'
  const parts = splitTrustedBlocks(md)
  assert.deepEqual(parts.map((part) => part.kind), ['text', 'block', 'text'])
  assert.match(parts[0].text, /\{\{badge:success:完成\}\}/u, '行内 token 不再被预切分')
  assert.equal(parts[1].kind, 'block')
  assert.match(parts[2].text.trim(), /^收尾$/u)
})

test('块级专用切分：没有块级标记时整段是一个文本段；裸 <ui> 与代码围栏保护照旧', () => {
  assert.deepEqual(splitTrustedBlocks('纯文本 {{icon:check}} 一句'), [{ kind: 'text', text: '纯文本 {{icon:check}} 一句' }])
  const bare = splitTrustedBlocks('裸块示例：\n<ui fallback="f"><text>x</text></ui>\n之后')
  assert.equal(bare.some((part) => part.kind === 'block' && part.lang === 'ml-bare'), true)
  const guarded = splitTrustedBlocks('```js\nconst s = "<ui title=\\"a\\"></ui>"\n```')
  assert.equal(guarded.some((part) => part.kind === 'block'), false, '代码围栏里的 <ui> 不识别')
})

test('定稿流式切分：启用 includeOpenIui 后，尾部开放围栏沿用闭合前的块位置', () => {
  const openSource = '开头\n```iui\n<ui title="同一块"><text>内容'
  const closedSource = openSource + '</text></ui>\n```\n结尾'
  const open = splitTrustedBlocks(openSource, { includeOpenIui: true })
  const closed = splitTrustedBlocks(closedSource, { includeOpenIui: true })

  assert.deepEqual(open.map((part) => part.kind), ['text', 'block'])
  assert.deepEqual(open[1], { kind: 'block', lang: 'iui', raw: '<ui title="同一块"><text>内容', open: true })
  assert.deepEqual(closed.map((part) => part.kind), ['text', 'block', 'text'])
  assert.deepEqual(closed[1], { kind: 'block', raw: '<ui title="同一块"><text>内容</text></ui>\n', lang: 'iui' })
  assert.equal(closed[2].text, '\n结尾')
  assert.equal(splitTrustedBlocks(openSource)[0].text, openSource, '默认模式继续把开放围栏作为原始 Markdown')
  assert.equal(Object.hasOwn(splitTrustedBlocks(closedSource, { includeOpenIui: true })[1], 'open'), false,
    '闭合块保持旧对象形状，不增加 open:false')
})

test('includeOpenIui 不越过外层 Markdown 围栏或非精确的尾部围栏', () => {
  const tainted = [
    '说明\n```md\n```iui\n<ui title="示例">',
    '说明\n~~~~markdown\n```iui\n<ui title="示例">\n~~~~',
    '前文提到 ```iui\n<ui title="行内">',
  ]
  for (const source of tainted) {
    assert.deepEqual(splitTrustedBlocks(source, { includeOpenIui: true }), [{ kind: 'text', text: source }], source)
  }
  const nonExact = '```iui extra\n<ui title="非精确标签">'
  assert.deepEqual(splitTrustedBlocks(nonExact, { includeOpenIui: true }), [{ kind: 'text', text: nonExact }])
})

test('```html 围栏：成为 lang=html 的块级段；流式期间不参与围栏路由（保持文本）', () => {
  const parts = splitTrustedBlocks('前文\n```html\n<html><body>x</body></html>\n```\n后文')
  assert.deepEqual(parts.map((part) => part.kind), ['text', 'block', 'text'])
  assert.equal(parts[1].lang, 'html')
  const open = splitStreamingFence('```html\n<html><body>部分</body>')
  assert.equal(open.hasOpen, false, 'html 围栏不做流式增量，闭合才成块')
  const legacy = splitTrustedMarkdown('```html\n<html></html>\n```')
  assert.equal(legacy.some((part) => part.kind === 'block'), true, '旧切分路径同样识别 html 围栏')
})

test('围栏收尾必须独占一行：文档里行内的 ``` 不再把围栏腰斩（rc.13 实测翻车回归）', () => {
  // 沙箱文档正文里写了 "```html" 字样（例如讲解围栏语法），旧的正则在这里提前收尾，
  // 结果前半截进 iframe、后半截漏成聊天正文。
  const doc = '```html\n<html><body><td>```html 示例</td><p>尾巴</p></body></html>\n```\n后文'
  const parts = splitTrustedBlocks(doc)
  assert.deepEqual(parts.map((part) => part.kind), ['block', 'text'])
  assert.equal(parts[0].lang, 'html')
  assert.match(parts[0].raw, /```html 示例/u, '行内反引号应留在文档内容里')
  assert.match(parts[0].raw, /<p>尾巴<\/p>/u, '收尾之后的内容不能被切走')
  assert.match(parts[1].text, /后文/u)
  // 行内提及 ```html 不算开启围栏（开启也必须独占一行）
  const inlineMention = '这段讲 ```html\n<html></html>\n``` 怎么写'
  assert.equal(splitTrustedBlocks(inlineMention).some((part) => part.kind === 'block'), false)
})

test('流式增量同样只认行首收尾：行内 ``` 期间不结束围栏', () => {
  const streaming = splitStreamingFence('```iui\n<ui title="a">\n```这不是收尾\n')
  assert.equal(streaming.hasOpen, true, '行内 ``` 不应被当作闭合')
  const closed = splitStreamingFence('```iui\n<ui title="a"></ui>\n```\n')
  assert.equal(closed.hasOpen, false, '独占一行的 ``` 正常闭合')
})

// --- MIO-56：代码区域识别（缩进代码块 / 普通围栏 / 行内代码 span）与裸 UI 有界 ---

test('MIO-56 四空格缩进代码块：裸 <ui> 与行内 token 保持代码文本', () => {
  const md = '示例：\n\n    <ui title="代码示例"></ui>\n    {{badge:success:代码里}}\n\n结束。'
  assert.deepEqual(splitTrustedMarkdown(md), [{ kind: 'text', text: md }])
  assert.deepEqual(splitTrustedBlocks(md), [{ kind: 'text', text: md }])
  assert.equal(hasTrustedMarkup(md), false)
})

test('MIO-56 tab 缩进代码块与 CRLF：同样不产生任何片段', () => {
  const tab = '示例：\n\n\t<ui title="tab 示例"></ui>\n\t{{icon:check}}\n\n结束。'
  assert.deepEqual(splitTrustedMarkdown(tab), [{ kind: 'text', text: tab }])
  assert.equal(hasTrustedMarkup(tab), false)

  const crlf = '示例：\r\n\r\n    <ui title="crlf 示例"></ui>\r\n    {{badge:success:crlf}}\r\n\r\n结束。'
  assert.deepEqual(splitTrustedMarkdown(crlf), [{ kind: 'text', text: crlf }])
  assert.equal(hasTrustedMarkup(crlf), false)
})

test('MIO-56 行内代码 span：token 不切分，跨行裸 <ui> 也不成块', () => {
  const single = '写法 `{{badge:success:行内代码}}` 与 ``{{icon:check}}`` 都保持字面量。'
  assert.deepEqual(splitTrustedMarkdown(single), [{ kind: 'text', text: single }])
  assert.equal(hasTrustedMarkup(single), false)

  const multiline = '跨行代码：`标签\n<ui title="行内"></ui>\n` 结束'
  assert.deepEqual(splitTrustedMarkdown(multiline), [{ kind: 'text', text: multiline }])
  assert.equal(hasTrustedMarkup(multiline), false)

  // 未闭合的反引号按字面处理，不影响后面的正常 token
  const unclosed = '一个反引号 ` 后面 {{badge:success:正常}}。'
  const parts = splitTrustedMarkdown(unclosed)
  assert.deepEqual(parts.map((part) => part.kind), ['text', 'inline', 'text'])
  assert.deepEqual(parts[1].node, { type: 'badge', props: { tone: 'success', text: '正常' } })
})

test('MIO-56 普通语言围栏：内部 <ui> 与 token 保持代码文本（回归）', () => {
  const md = '参考：\n```js\nconst x = "<ui title=\\"a\\"></ui>"\nconst b = "{{badge:success:x}}"\n```\n结束'
  assert.deepEqual(splitTrustedMarkdown(md), [{ kind: 'text', text: md }])
  assert.deepEqual(splitTrustedBlocks(md), [{ kind: 'text', text: md }])
  assert.equal(hasTrustedMarkup(md), false)
})

test('MIO-56 缩进代码结束后正文裸 <ui> 仍成块（不越界，也不误伤）', () => {
  const md = '示例：\n\n    <ui title="示例"></ui>\n\n正文。\n\n<ui title="真组件" fallback="f"><text>x</text></ui>\n\n尾巴。'
  const parts = splitTrustedMarkdown(md)
  assert.deepEqual(parts.map((part) => part.kind), ['text', 'block', 'text'])
  assert.equal(parts[1].lang, 'ml-bare')
  assert.match(parts[1].raw, /^<ui title="真组件"/u)
  assert.match(parts[0].text, /^示例：\n\n    <ui title="示例"><\/ui>/u, '缩进示例原样留在文本段里')
  assert.equal(hasTrustedMarkup(md), true, '真实裸 UI 仍算受信标记')
})

test('MIO-56 裸 UI：块内空行照常渲染，未闭合时不吞后续正文', () => {
  // 块内空行是合法写法（miopiik-ml 常分多段），不能被当成段落边界而放弃识别
  const multiline = '<ui title="多段" fallback="f">\n<row><text>a</text></row>\n\n<row><text>b</text></row>\n</ui>'
  const parts = splitTrustedMarkdown(multiline)
  assert.deepEqual(parts.map((part) => part.kind), ['block'])
  assert.equal(parts[0].lang, 'ml-bare')
  assert.match(parts[0].raw, /<text>a<\/text>[\s\S]*\n\n[\s\S]*<text>b<\/text>/u)

  // 开标签后紧跟空行、两个 <text> 之间再空行：同样是完整合法块
  const spaced = '<ui density="auto" fallback="f">\n\n<text>一</text>\n\n<text>二</text>\n\n</ui>'
  const spacedParts = splitTrustedMarkdown(spaced)
  assert.deepEqual(spacedParts.map((part) => part.kind), ['block'])
  assert.equal(spacedParts[0].raw, spaced)

  // 没有闭合标签：非贪婪匹配不成立，整段原样保留（不吞后面的正文）
  const unclosed = '说明\n\n<ui title="半截">\n\n后面这段是正文，没有闭合标签。\n\n尾巴。'
  assert.deepEqual(splitTrustedMarkdown(unclosed), [{ kind: 'text', text: unclosed }])
  assert.equal(hasTrustedMarkup(unclosed), false)
})

test('MIO-56 未闭合首块不吞后续合法块：首段留文本，后面的裸 UI 仍成 block', () => {
  const md = '<ui title="未闭合">\n\n中间文字\n\n<ui title="合法" fallback="f"><text>x</text></ui>\n\n尾巴'
  const parts = splitTrustedMarkdown(md)
  assert.deepEqual(parts.map((part) => part.kind), ['text', 'block', 'text'])
  assert.match(parts[0].text, /^<ui title="未闭合">\n\n中间文字\n\n$/u, '未闭合首块按原文留在文本里')
  assert.match(parts[1].raw, /^<ui title="合法" fallback="f">/u, '后面的合法裸 UI 正常成块')
  assert.match(parts[2].text, /尾巴/u)

  // 只有未闭合 <ui>（没有任何 </ui>）：不产生 block，全部原文
  const lonely = '说明\n\n<ui title="没有闭合">\n\n中间文字\n\n尾巴。'
  assert.deepEqual(splitTrustedMarkdown(lonely), [{ kind: 'text', text: lonely }])
  assert.equal(hasTrustedMarkup(lonely), false)
})

test('MIO-56 缩进代码按 4 列制表位计算：空格+Tab 累计到第 4 列也算代码', () => {
  // 4 空格、1 tab、2 空格+tab、1 空格+tab（tab stop 4）都到第 4 列
  for (const indent of ['    ', '\t', '  \t', ' \t', '   \t']) {
    const md = `示例：\n\n${indent}<ui title="代码"></ui>\n${indent}{{badge:success:代码}}\n\n结束。`
    const label = `缩进 ${JSON.stringify(indent)}`
    assert.deepEqual(splitTrustedMarkdown(md), [{ kind: 'text', text: md }], label)
    assert.deepEqual(splitTrustedBlocks(md), [{ kind: 'text', text: md }], label)
    assert.equal(hasTrustedMarkup(md), false, label)
  }

  // 3 空格 + 正文：不是缩进代码，裸 <ui> 仍识别、token 仍切分
  const three = '示例：\n\n   <ui title="正文" fallback="f"><text>x</text></ui>\n'
  assert.equal(splitTrustedMarkdown(three).some((part) => part.kind === 'block'), true)
  const token = '示例：\n\n   {{badge:success:正文}}\n'
  assert.equal(hasTrustedMarkup(token), true)
})

test('MIO-56 列表/引用行首的 <ui> 属容器内嵌：不识别为块，容器文本原样保留', () => {
  const list = '- <ui title="列表内" fallback="f"><text>x</text></ui>\n- 第二项 {{badge:success:保留}}'
  const listParts = splitTrustedMarkdown(list)
  assert.equal(listParts.some((part) => part.kind === 'block'), false, '行首是列表 marker，不是裸 UI')
  const listText = listParts.filter((part) => part.kind === 'text').map((part) => part.text).join('')
  assert.match(listText, /^- <ui title="列表内"/u, '列表 marker 与内嵌标签原样保留')
  assert.match(listText, /\n- 第二项 $/u)
  assert.equal(listParts.filter((part) => part.kind === 'inline').length, 1, '容器内的行内 token 照常切分')

  const quote = '> <ui title="引用内" fallback="f"><text>x</text></ui>\n> 第二行'
  const quoteParts = splitTrustedMarkdown(quote)
  assert.equal(quoteParts.some((part) => part.kind === 'block'), false)
  assert.equal(quoteParts[0].text, quote, '引用行原样保留')
  assert.deepEqual(splitTrustedBlocks(quote), [{ kind: 'text', text: quote }])
})

test('MIO-56 缩进代码里未闭合的 <ui> 不连带吞掉后面的真裸 UI', () => {
  const md = '示例：\n\n    <ui title="代码示例">\n\n正文。\n\n<ui title="真组件" fallback="f"><text>x</text></ui>\n\n尾巴。'
  const parts = splitTrustedMarkdown(md)
  assert.deepEqual(parts.map((part) => part.kind), ['text', 'block', 'text'])
  assert.match(parts[1].raw, /^<ui title="真组件"/u)
  assert.match(parts[0].text, /    <ui title="代码示例">/u)
})

test('MIO-56 混排顺序与内容：文字+列表+引用+围栏+裸 UI+行内代码', () => {
  const md = [
    '开头 {{badge:success:正文}}。',
    '',
    '- 列表项 {{icon:check}}',
    '- 第二项',
    '',
    '> 引用里提到 <ui> 但不是行首。',
    '',
    '```iui',
    '<ui title="围栏" fallback="f"><text>hi</text></ui>',
    '```',
    '',
    '<ui title="裸" fallback="f"><metric label="a" value="1"/></ui>',
    '',
    '结尾 `{{code:示例}}` 行内代码。',
  ].join('\n')
  const parts = splitTrustedMarkdown(md)
  assert.deepEqual(parts.map((part) => part.kind), ['text', 'inline', 'text', 'inline', 'text', 'block', 'text', 'block', 'text'])
  assert.equal(parts[0].text, '开头 ')
  assert.deepEqual(parts[1].node, { type: 'badge', props: { tone: 'success', text: '正文' } })
  assert.equal(parts[3].node.type, 'icon')
  assert.equal(parts[2].text, '。\n\n- 列表项 ')
  assert.match(parts[4].text, /\n- 第二项\n/u)
  assert.match(parts[4].text, /> 引用里提到 <ui> 但不是行首。/u)
  assert.match(parts[5].raw, /<ui title="围栏"/u)
  assert.equal(parts[7].lang, 'ml-bare')
  assert.match(parts[7].raw, /^<ui title="裸"/u)
  assert.match(parts[8].text, /结尾 `\{\{code:示例\}\}` 行内代码。/u)
  assert.equal(parts.filter((part) => part.kind === 'inline' && part.node.type === 'code').length, 0,
    '行内代码 span 里的 {{code:...}} 不切分')

  const blocks = splitTrustedBlocks(md)
  assert.deepEqual(blocks.map((part) => part.kind), ['text', 'block', 'text', 'block', 'text'])
  const text = blocks.filter((part) => part.kind === 'text').map((part) => part.text).join('')
  assert.match(text, /- 列表项 \{\{icon:check\}\}/u, '列表 marker 与字面量 token 都保留')
  assert.match(text, /> 引用里提到 <ui> 但不是行首。/u, '引用 marker 与正文保留')
  assert.match(text, /结尾 `\{\{code:示例\}\}` 行内代码。/u)
})

test('MIO-56 列表/引用容器：marker 与缩进保持原样，行内 token 照常切分（不被误判为代码）', () => {
  const md = '- 一级 {{badge:neutral:一}}\n  - 二级 {{badge:neutral:二}}\n\n> 引用 {{icon:check}}\n> 第二行\n'
  const parts = splitTrustedMarkdown(md)
  assert.equal(parts.filter((part) => part.kind === 'inline').length, 3)
  const text = parts.filter((part) => part.kind === 'text').map((part) => part.text).join('')
  assert.ok(text.includes('- 一级 '))
  assert.ok(text.includes('  - 二级 '))
  assert.ok(text.includes('> 引用 '))
  assert.ok(text.includes('> 第二行'))
})

test('MIO-56 splitTrustedBlocks：代码区域原样、行内 token 保持字面量', () => {
  const md = '普通 {{badge:success:正文}}\n\n    {{icon:check}}\n\n`{{code:x}}`\n\n```js\n{{badge:success:code}}\n```'
  assert.deepEqual(splitTrustedBlocks(md), [{ kind: 'text', text: md }])
})

test('MIO-56 未闭合围栏：后续 token 与 <ui> 全部保持原文（回归）', () => {
  const md = '```js\n<ui title="a"></ui>\n{{badge:success:x}}'
  assert.deepEqual(splitTrustedMarkdown(md), [{ kind: 'text', text: md }])
  assert.equal(hasTrustedMarkup(md), false)
})

test('MIO-56 流式：缩进的 ```iui 不算围栏，不触发流式切分', () => {
  const source = '正文\n\n    ```iui\n\t<ui title="缩进示例">'
  assert.deepEqual(splitStreamingFence(source), { pre: source, live: '', hasOpen: false })
  assert.deepEqual(splitTrustedMarkdown(source), [{ kind: 'text', text: source }])
  assert.equal(hasTrustedMarkup(source), false)
})

test('MIO-56 标题/分隔线后紧跟的缩进代码同样受保护', () => {
  const heading = '## 示例\n    <ui title="标题后代码"></ui>\n    {{badge:success:标题后}}\n'
  assert.deepEqual(splitTrustedMarkdown(heading), [{ kind: 'text', text: heading }])
  assert.equal(hasTrustedMarkup(heading), false)

  const rule = '说明\n\n---\n    <ui title="分隔线后代码"></ui>\n    {{icon:check}}\n'
  assert.deepEqual(splitTrustedMarkdown(rule), [{ kind: 'text', text: rule }])

  // 普通段落行之后的 4 空格是段落续行（缩进代码不能打断段落）；它同样不是块级卡片的起点，
  // 保持文本，避免模型把示例写成段落续行时被渲染成活卡。
  const loose = '段落行\n    <ui title="续行" fallback="f"><text>x</text></ui>'
  assert.deepEqual(splitTrustedMarkdown(loose), [{ kind: 'text', text: loose }])
  assert.equal(hasTrustedMarkup(loose), false)

  // 0–3 列缩进仍是合法块级位置，保留裸 UI 兜底。
  const shallow = '段落行\n   <ui title="浅缩进" fallback="f"><text>x</text></ui>'
  assert.equal(splitTrustedMarkdown(shallow).some((part) => part.kind === 'block' && part.lang === 'ml-bare'), true)
})
