#!/usr/bin/env node
/**
 * 生成"Markdown 受信嵌入"实验分支：把已安装的 ui-chat 客户端包复制到本仓库，
 * 只在 AssistantMarkdown 的 text 分支插入一个受控挂钩，其余保持与上游逐字节一致。
 *
 *   node tools/fork-chat-embeds.mjs          # 生成/更新分支（需要真实 DSH 安装）
 *   node tools/fork-chat-embeds.mjs --check  # 只校验分支是否与当前上游一致（只读，CI 用）
 *
 * 支持的上游包与构建格式（版本从 <upstream>/package.json 读取，未知版本明确失败）：
 *   - 0.2.2-rc.1      pretty（本机全局 DSH 基线，本地回归）
 *   - 0.2.2-rc.5      minified（官方发布包）
 *   - 0.2.3-alpha.4   minified（官方发布包）
 *   - 0.3.0-rc.1      minified（官方发布包；committed patch 的 target；紧凑单行构建，
 *                     `case\`text\`:` 形状与 0.2.3 系列相同，仅空白与别名不同）
 *
 * 宿主标识符不写死：react alias、jsx runtime alias、primitives 绑定名与 jsx 调用形状
 * 全部从上游源码动态捕获（pretty 与 minified 用同一套锚点）。只替换 text 分支里的
 * 渲染语句（case 标签与 break 保持上游原样），helper 注入后先做语法校验再落盘。
 *
 * 上游来源：
 *   - 默认从 MIOPIIK_DSH_DIR（或探测常见 npm 全局前缀）解析 @deepseek-ai/dsh-client-ui-chat；
 *   - MIOPIIK_UPSTREAM_DIR 可直接指向任意 ui-chat 包目录（测试夹具 / 官方解包目录），
 *     仍保留"上游不得解析到本仓库"的保护（.dsh/tmp 下的测试夹具例外）。
 *   - MIOPIIK_FORK_DIR / MIOPIIK_FORK_PATCH 可把输出指到临时目录（单测与多版本验证用）。
 *
 * 没有 DSH 安装时：
 *   - `--check` 打印明确提示并按"无 fork 即无漂移"退出 0（干净 clone / CI 不会失败）；
 *   - 生成模式直接给出可操作的错误并退出 1。
 *
 * 注意：不修改系统安装目录，不参与运行中服务；`--check` 绝不重建/改写 fork，也不删除
 * 依赖链接。启用需在 profile 配置里把 ui-chat 指向本目录并重启 DSH
 * （见 docs/UPSTREAM-MARKDOWN-EMBED.md）。
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import vm from 'node:vm'

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function envPath(name, fallback) {
  const value = process.env[name]
  return value === undefined || value === '' ? fallback : resolve(value)
}

// 输出位置可用环境变量覆盖（相对路径按当前工作目录解析）：回归测试写到临时目录，
// 避免重建正在被服务加载的 fork。
export const forkDir = envPath('MIOPIIK_FORK_DIR', join(root, 'upstream', 'dsh-client-ui-chat-embeds'))
export const patchPath = envPath('MIOPIIK_FORK_PATCH', join(root, 'patches', 'chat-markdown-embeds.patch'))

/** committed patch 的目标版本：官方 0.3.0-rc.1（minified）。 */
export const PATCH_TARGET_VERSION = '0.3.0-rc.1'
/** 支持的上游版本 -> 期望的构建格式。 */
export const SUPPORTED_VERSIONS = Object.freeze({
  '0.2.2-rc.1': 'pretty',
  '0.2.2-rc.5': 'minified',
  '0.2.3-alpha.4': 'minified',
  '0.3.0-rc.1': 'minified',
})
const SUPPORTED_LIST = Object.keys(SUPPORTED_VERSIONS).map((version) => `${version}（${SUPPORTED_VERSIONS[version]}）`).join('、')

export const MARK_BEGIN = '\t\t// >>> miopiik:markdown-embeds (fork patch; see docs/UPSTREAM-MARKDOWN-EMBED.md)'
export const MARK_END = '\t\t// <<< miopiik:markdown-embeds'

const PKG_NAME = '@deepseek-ai/dsh-client-ui-chat'

export class ForkGeneratorError extends Error {
  constructor(message, details = {}) {
    super(message)
    this.name = 'ForkGeneratorError'
    this.details = details
  }
}

/** DSH 安装候选；只基于 os.homedir()/系统前缀，避免把任何用户名写死。 */
const DSH_DIR_CANDIDATES = [
  join(homedir(), '.npm-global', 'lib', 'node_modules', '@deepseek-ai', 'dsh'),
  join(homedir(), '.local', 'lib', 'node_modules', '@deepseek-ai', 'dsh'),
  '/usr/local/lib/node_modules/@deepseek-ai/dsh',
  '/usr/lib/node_modules/@deepseek-ai/dsh',
]

/**
 * 解析 DSH 安装目录：MIOPIIK_DSH_DIR 优先，其次探测常见 npm 全局前缀。
 * 返回的路径可能不存在（由调用方决定报错还是降级）。
 */
export function resolveDshDir() {
  if (process.env.MIOPIIK_DSH_DIR !== undefined && process.env.MIOPIIK_DSH_DIR !== '') return process.env.MIOPIIK_DSH_DIR
  for (const candidate of DSH_DIR_CANDIDATES) if (existsSync(join(candidate, 'package.json'))) return candidate
  return DSH_DIR_CANDIDATES[0]
}

export function isDshInstalled(dshDir = resolveDshDir()) {
  return existsSync(join(dshDir, 'package.json'))
}

function isInsideDir(target, dir) {
  const rel = relative(dir, target)
  return rel === '' || (!rel.startsWith('..' + sep) && rel !== '..' && !isAbsolute(rel))
}

/**
 * "不得解析到本仓库"保护：上游绝不能是本仓库里的 fork/自身（否则就是自我复制）。
 * 例外：.dsh/tmp/ 下的测试夹具（gitignored）允许，便于用合成 fake DSH 安装做单测。
 */
function assertNotSelfCopy(upstreamDir) {
  let real
  try {
    real = realpathSync(upstreamDir)
  } catch {
    real = resolve(upstreamDir)
  }
  const repoReal = realpathSync(root)
  if (!isInsideDir(real, repoReal)) return
  const tmpReal = join(repoReal, '.dsh', 'tmp')
  if (isInsideDir(real, tmpReal)) return
  throw new ForkGeneratorError(
    `上游解析到了本仓库（${real}），请检查 MIOPIIK_DSH_DIR / MIOPIIK_UPSTREAM_DIR 或 profile 覆盖链接；` +
      '上游应来自 DSH 安装（或 .dsh/tmp 下的测试夹具），否则会自我复制。',
    { upstreamDir: real },
  )
}

function assertUiChatPackage(dir) {
  const pkgPath = join(dir, 'package.json')
  if (!existsSync(pkgPath)) {
    throw new ForkGeneratorError(`上游目录缺少 package.json：${dir}（请指向 @deepseek-ai/dsh-client-ui-chat 包目录）`)
  }
  let pkg
  try {
    pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  } catch (error) {
    throw new ForkGeneratorError(`无法解析上游 package.json：${pkgPath}（${error.message}）`)
  }
  if (pkg.name !== PKG_NAME) {
    throw new ForkGeneratorError(`上游目录不是 ${PKG_NAME}：${dir}（package.json name=${String(pkg.name)}）`)
  }
  if (!existsSync(join(dir, 'lib', 'client.js'))) {
    throw new ForkGeneratorError(`上游目录缺少 lib/client.js：${dir}（不是完整的 ui-chat 构建产物）`)
  }
  return { version: String(pkg.version ?? ''), name: pkg.name }
}

/** MIOPIIK_UPSTREAM_DIR：直接指向 ui-chat 包目录（测试夹具/官方包），保留自我复制保护。 */
export function resolveExplicitUpstreamDir(dir) {
  const abs = resolve(dir)
  assertNotSelfCopy(abs)
  assertUiChatPackage(abs)
  return abs
}

/**
 * 从 DSH 安装目录解析上游 ui-chat。必须来自安装目录而不是 profile：profile 里可能已有本
 * fork 的覆盖链接，否则会把 fork 当成上游（自我复制）并把依赖根算到仓库里。
 */
export function resolveUpstreamDir(dshDir = resolveDshDir()) {
  if (process.env.MIOPIIK_UPSTREAM_DIR !== undefined && process.env.MIOPIIK_UPSTREAM_DIR !== '') {
    return resolveExplicitUpstreamDir(process.env.MIOPIIK_UPSTREAM_DIR)
  }
  if (!isDshInstalled(dshDir)) {
    throw new ForkGeneratorError(`未找到 DSH 安装：${dshDir}。生成 fork 需要真实 DSH 安装；请用 MIOPIIK_DSH_DIR 指向它（通常是 npm root -g 下的 @deepseek-ai/dsh），或用 MIOPIIK_UPSTREAM_DIR 直接指向 ui-chat 包目录。`)
  }
  let upstream
  try {
    upstream = dirname(createRequire(join(dshDir, 'package.json')).resolve(`${PKG_NAME}/package.json`))
  } catch (error) {
    throw new ForkGeneratorError(`无法从 DSH 安装解析 ${PKG_NAME}（${error.code ?? error.message}）；请确认 MIOPIIK_DSH_DIR 指向完整的 DSH 安装。`)
  }
  const resolved = resolve(upstream)
  assertNotSelfCopy(resolved)
  assertUiChatPackage(resolved)
  return resolved
}

export function forkReady() {
  return existsSync(join(forkDir, 'lib', 'client.js'))
}

// ---------------------------------------------------------------------------
// 上游结构分析：动态捕获宿主标识符与锚点（pretty / minified 共用）
// ---------------------------------------------------------------------------

const ASSISTANT_ANCHOR_LABEL = 'const AssistantMarkdown = (0, <react>.memo)(function AssistantMarkdown('
const TEXT_CASE_PATTERN = /case\s*(["'`])text\1\s*:/gu
const REASONING_CASE_PATTERN = /case\s*(["'`])reasoning\1\s*:/gu
const NEXT_CASE_PATTERN = /case\s*(["'`])(?:text|reasoning|image|tool-call|default|[A-Za-z-]+)\1\s*:/gu
const JSX_CALL_HEAD = /^\(0,\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\.jsx\)\(([A-Za-z_$][A-Za-z0-9_$]*)\.MarkdownText\s*,\s*\{/u
const KEY_ARG = /^,\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\)$/u

/**
 * 从 openIndex 处的开括号（( / { / [）找到配对的闭括号，跳过字符串字面量。
 * 上游 text 分支的渲染调用里没有模板字符串，普通引号即可覆盖。
 */
function scanBalanced(source, openIndex) {
  const open = source[openIndex]
  const close = open === '(' ? ')' : open === '{' ? '}' : open === '[' ? ']' : null
  if (close === null) return -1
  let depth = 0
  let quote = null
  for (let index = openIndex; index < source.length; index += 1) {
    const char = source[index]
    if (quote !== null) {
      if (char === '\\') {
        index += 1
        continue
      }
      if (char === quote) quote = null
      continue
    }
    if (char === '"' || char === "'" || char === '`') {
      quote = char
      continue
    }
    if (char === open) depth += 1
    else if (char === close) {
      depth -= 1
      if (depth === 0) return index
    }
  }
  return -1
}

/**
 * 渲染语句是 `(0, jsx)(Prim.MarkdownText, { ... }, key)` 的链式调用：
 * 先配平第一个括号组（`(0, jsx)`），若紧跟另一个参数列表则继续配平，直到表达式结束。
 */
function scanChainedCall(source, openIndex) {
  let cursor = openIndex
  for (;;) {
    const end = scanBalanced(source, cursor)
    if (end < 0) return -1
    let next = end + 1
    while (next < source.length && /\s/u.test(source[next])) next += 1
    if (source[next] === '(') {
      cursor = next
      continue
    }
    return end
  }
}

function nextMatch(pattern, source, from) {
  pattern.lastIndex = from
  const match = pattern.exec(source)
  return match === null ? null : { match, index: match.index, end: match.index + match[0].length }
}

/**
 * 分析上游 lib/client.js：定位 AssistantMarkdown、text 分支的渲染语句，并捕获
 * react alias / jsx runtime alias / primitives 绑定名 / key 参数。
 * 结构不匹配时返回 missing 列表（调用方汇总成带版本与支持清单的错误）。
 */
export function analyzeHostSource(source, { version = null } = {}) {
  const missing = []
  const analysis = {
    version,
    format: null,
    reactAlias: null,
    jsxAlias: null,
    primitivesAlias: null,
    keyName: null,
    caseLabel: null,
    propsSource: null,
    renderSource: null,
    ranges: {},
    missing,
  }

  const memo = /const\s+AssistantMarkdown\s*=\s*\(0,\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\.memo\)\(function\s+AssistantMarkdown\s*\(/u.exec(source)
  if (memo === null) {
    missing.push(ASSISTANT_ANCHOR_LABEL)
    return analysis
  }
  analysis.reactAlias = memo[1]
  analysis.ranges.assistantStart = memo.index

  const textCase = nextMatch(TEXT_CASE_PATTERN, source, memo.index + memo[0].length)
  if (textCase === null) {
    missing.push('AssistantMarkdown 内的 text 分支：case "text":（pretty）/ case `text`:（minified）')
    return analysis
  }
  analysis.format = textCase.match[1] === '`' ? 'minified' : 'pretty'
  analysis.caseLabel = source.slice(textCase.index, textCase.end)
  analysis.ranges.textCaseStart = textCase.index
  analysis.ranges.caseBodyStart = textCase.end

  const pushAt = source.indexOf('rendered.push(', textCase.end)
  if (pushAt < 0) {
    missing.push('text 分支内的 rendered.push(...) 渲染语句')
    return analysis
  }
  const pushOpen = pushAt + 'rendered.push'.length
  let exprStart = pushOpen + 1
  while (exprStart < source.length && /\s/u.test(source[exprStart])) exprStart += 1
  const exprEnd = scanChainedCall(source, exprStart)
  if (exprEnd < 0) {
    missing.push('text 分支 rendered.push(...) 的配对右括号')
    return analysis
  }
  let afterExpr = exprEnd + 1
  while (afterExpr < source.length && /\s/u.test(source[afterExpr])) afterExpr += 1
  if (source[afterExpr] !== ')') {
    missing.push('text 分支 rendered.push(...) 的闭合括号')
    return analysis
  }
  let renderEnd = afterExpr + 1
  if (source[renderEnd] === ';') renderEnd += 1
  analysis.renderSource = source.slice(pushAt, renderEnd)
  analysis.ranges.renderStart = pushAt
  analysis.ranges.renderEnd = renderEnd

  const callSource = source.slice(exprStart, exprEnd + 1)
  const head = JSX_CALL_HEAD.exec(callSource)
  if (head === null) {
    missing.push('jsx 调用形状 (0, <jsxRuntime>.jsx)(<primitives>.MarkdownText, { ... }, <key>)')
    return analysis
  }
  analysis.jsxAlias = head[1]
  analysis.primitivesAlias = head[2]

  const propsOpen = exprStart + head[0].length - 1
  const propsClose = scanBalanced(source, propsOpen)
  if (propsClose < 0) {
    missing.push('MarkdownText 的 props 对象（配对右花括号）')
    return analysis
  }
  analysis.propsSource = source.slice(propsOpen, propsClose + 1)
  const keyMatch = KEY_ARG.exec(source.slice(propsClose + 1, exprEnd + 1))
  if (keyMatch === null) missing.push('MarkdownText jsx 调用的 key 参数')
  else analysis.keyName = keyMatch[1]

  if (!/(?:^|[{,]\s*)text\s*:/u.test(analysis.propsSource)) missing.push('text 分支 props 里的 text: block.text')
  if (!/\btextInteractionSource\b/u.test(analysis.propsSource)) missing.push('text 分支 props 里的 textInteractionSource')

  const breakAt = source.slice(renderEnd, renderEnd + 80).trimStart()
  if (!breakAt.startsWith('break;')) missing.push('text 分支渲染语句之后的 break;')

  const reasoningCase = nextMatch(REASONING_CASE_PATTERN, source, textCase.end)
  if (reasoningCase === null) {
    missing.push('AssistantMarkdown 内的 reasoning 分支（case "reasoning":）')
  } else {
    analysis.ranges.reasoningStart = reasoningCase.index
    const nextCase = nextMatch(NEXT_CASE_PATTERN, source, reasoningCase.end)
    analysis.ranges.reasoningEnd = nextCase === null ? source.length : nextCase.index
  }

  const expectedFormat = SUPPORTED_VERSIONS[version]
  if (expectedFormat !== undefined && analysis.format !== null && analysis.format !== expectedFormat) {
    missing.push(`构建格式与版本不匹配（${version} 期望 ${expectedFormat}，实际 ${analysis.format}）`)
  }
  return analysis
}

function structureError({ upstreamDir, version, analysis, formatHint }) {
  const format = analysis.format ?? formatHint ?? '未知'
  const anchors = analysis.missing.length > 0 ? analysis.missing : ['（未识别到任何已知锚点）']
  return new ForkGeneratorError(
    [
      `无法识别上游结构：${PKG_NAME} ${version || '(未知版本)'}（${format}）`,
      `上游目录：${upstreamDir}`,
      `支持的版本：${SUPPORTED_LIST}`,
      '缺失锚点：',
      ...anchors.map((anchor) => `  - ${anchor}`),
    ].join('\n'),
    { upstreamDir, version, format, missingAnchors: anchors },
  )
}

function unsupportedVersionError({ upstreamDir, version }) {
  return new ForkGeneratorError(
    [
      `不支持的上游版本：${PKG_NAME} ${version || '(未知版本)'}`,
      `上游目录：${upstreamDir}`,
      `支持的版本：${SUPPORTED_LIST}`,
      '处理方式：安装受支持的 DSH / ui-chat 版本，或为该版本补充锚点与回归测试后再运行生成器。',
    ].join('\n'),
    { upstreamDir, version, supportedVersions: Object.keys(SUPPORTED_VERSIONS) },
  )
}

export function readUpstreamPackage(upstreamDir) {
  return assertUiChatPackage(upstreamDir)
}

function assertSupportedVersion(meta, upstreamDir) {
  if (!Object.hasOwn(SUPPORTED_VERSIONS, meta.version)) throw unsupportedVersionError({ upstreamDir, version: meta.version })
}

// ---------------------------------------------------------------------------
// 注入内容（helper 与 text 分支替换）
// ---------------------------------------------------------------------------

/**
 * helper：能力标记、本地开关、分段、引用式链接定义收集、行内嫁接、块路由、局部降级。
 * 宿主标识符全部由分析结果注入，不写死任何上游别名。
 */
function helperSource({ react, jsx, primitives }) {
  const h = `(0, ${jsx}.jsx)`
  return String.raw`${MARK_BEGIN}
		// 能力标记：补丁被加载时置位，IUI 设置页据此显示"补丁已生效"。
		globalThis.__miopiikMarkdownEmbedsHost = true;
		// 安装独立 IUI 后默认启用；显式关闭时才交回原生 Markdown。
		function miopiikEnabled() {
			try {
				if (typeof localStorage !== "undefined" && localStorage.getItem("miopiik.markdownEmbeds") === "0") return false;
				return true;
			} catch {
				return true;
			}
		}
		function miopiikRegistry() {
			const registry = globalThis.__miopiikMarkdownEmbeds;
			return registry !== undefined && typeof registry.renderBlock === "function" ? registry : null;
		}
		// One ordered segment list keeps the open IUI block in place when the fence closes.
		function miopiikBlockSegments(text, streaming) {
			try {
				if (!miopiikEnabled()) return null;
				const registry = miopiikRegistry();
				if (registry === null || typeof registry.segmentsBlocks !== "function") return null;
				const canRecover = typeof registry.renderBlockInterrupted === "function";
				const legacy = !canRecover && streaming && typeof registry.renderBlockStreaming === "function"
					? registry.splitStreamingFence?.(text) : null;
				const parts = registry.segmentsBlocks(legacy?.hasOpen ? legacy.pre : text, { includeOpenIui: canRecover });
				if (!Array.isArray(parts)) return null;
				if (!legacy?.hasOpen) return parts;
				return [...parts.filter(part => part.kind !== "text" || part.text !== ""), { kind: "block", lang: "iui", raw: legacy.live, open: true }];
			} catch {
				return null;
			}
		}
		// 引用式链接（MIO-57）：同一段正文被卡片切成多个 MarkdownText 后，定义可能落在卡片
		// 另一侧。按 CommonMark 语义从纯文本段收集 link reference definition（跳过围栏代码/
		// 缩进代码；卡片 raw 不在 text 段内），再按"整条消息首次出现优先"前置给缺定义的文本段。
		// 只接受完整合法的定义：块起点（段首/空行后/围栏后）、≤3 空格缩进的 [label]:、合法
		// destination、可选 title（同行或原生允许的续行）；整条定义消费完后必须只剩空白。
		function miopiikLinkLabel(label) {
			return String(label).trim().replace(/[ \t\r\n]+/gu, " ").toLowerCase();
		}
		function miopiikLinkFence(line) {
			const match = /^ {0,3}(\u0060{3,}|~{3,})([^\u0060\n]*)$/u.exec(line);
			return match === null ? null : { marker: match[1], info: match[2] };
		}
		function miopiikLinkHeading(line) {
			return /^ {0,3}#{1,6}(?:[ \t]+|$)/u.test(line);
		}
		function miopiikLinkThematicBreak(line) {
			return /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/u.test(line);
		}
		// 空列表项（如单独一行 "-"）之后是新的块起点（原生同样在这里接受定义）。
		function miopiikLinkEmptyListItem(line) {
			return /^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]*$/u.test(line);
		}
		function miopiikLinkTitle(text) {
			return /^[ \t]*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\))[ \t]*$/u.test(text);
		}
		function miopiikLinkDestination(text) {
			const pointy = /^[ \t]*<((?:[^<>\\\n]|\\.)*)>/u.exec(text);
			if (pointy !== null) return { rest: text.slice(pointy[0].length) };
			// 未闭合/非法的尖括号 destination 不是定义
			if (text.trimStart().startsWith("<")) return null;
			const bare = /^[ \t]*([^\s]+)/u.exec(text);
			return bare === null ? null : { rest: text.slice(bare[0].length) };
		}
		function miopiikLinkBlockStart(line) {
			return miopiikLinkFence(line) !== null || miopiikLinkHeading(line) || miopiikLinkThematicBreak(line);
		}
		function miopiikLinkDefinitionAt(lines, index) {
			const labelMatch = /^ {0,3}\[((?:[^\[\]\\]|\\.){1,999})\]:/u.exec(lines[index]);
			if (labelMatch === null) return null;
			const consumed = [lines[index]];
			let rest = lines[index].slice(labelMatch[0].length);
			let destination = miopiikLinkDestination(rest);
			if (destination !== null) {
				rest = destination.rest;
			} else {
				// destination 在续行：首行冒号后必须只剩空白，续行不能是块级结构
				if (rest.trim() !== "") return null;
				const next = index + 1;
				if (next >= lines.length) return null;
				const candidate = lines[next];
				if (candidate.trim() === "" || miopiikLinkBlockStart(candidate)) return null;
				destination = miopiikLinkDestination(candidate);
				if (destination === null) return null;
				consumed.push(candidate);
				rest = destination.rest;
				index = next;
			}
			if (rest.trim() !== "") {
				// destination 后只允许完整 title；trailing junk（如 /url junk）不是定义
				if (!miopiikLinkTitle(rest)) return null;
			} else {
				// title 在续行（原生允许，可带缩进）；空行/块级结构/另一个定义不算
				const next = index + 1;
				if (next < lines.length && lines[next].trim() !== "" && miopiikLinkTitle(lines[next])) {
					consumed.push(lines[next]);
					index = next;
				}
			}
			return {
				label: miopiikLinkLabel(labelMatch[1]),
				source: consumed.map(line => line.replace(/^[ \t]{0,3}/u, "").trimEnd()).join("\n"),
				nextIndex: index + 1,
			};
		}
		function miopiikLinkDefinitions(text) {
			const lines = String(text ?? "").split(/\r?\n/gu);
			const definitions = [];
			let fence = null;
			// 段首（卡片/围栏切分后的段首同样是块起点）视为 block start。
			let blockStart = true;
			let index = 0;
			while (index < lines.length) {
				const line = lines[index];
				if (fence !== null) {
					const boundary = miopiikLinkFence(line);
					if (boundary !== null && boundary.marker[0] === fence[0] && boundary.marker.length >= fence.length && boundary.info.trim() === "") {
						fence = null;
						blockStart = true;
					}
					index += 1;
					continue;
				}
				const boundary = miopiikLinkFence(line);
				if (boundary !== null) {
					fence = boundary.marker;
					blockStart = false;
					index += 1;
					continue;
				}
				if (line.trim() === "") {
					blockStart = true;
					index += 1;
					continue;
				}
				if (/^(?: {4}|\t)/u.test(line)) {
					// 缩进代码块（blockStart 保持）或段落懒续行（不改变 blockStart）
					index += 1;
					continue;
				}
				if (blockStart) {
					const definition = miopiikLinkDefinitionAt(lines, index);
					if (definition !== null) {
						definitions.push(definition);
						blockStart = true;
						index = definition.nextIndex;
						continue;
					}
				}
				blockStart = miopiikLinkBlockStart(line) || miopiikLinkEmptyListItem(line);
				index += 1;
			}
			return definitions;
		}
		function miopiikLinkReferences(segments) {
			const seen = new Set();
			const definitions = [];
			segments.forEach((part, segmentIndex) => {
				if (part.kind !== "text") return;
				for (const definition of miopiikLinkDefinitions(part.text)) {
					if (seen.has(definition.label)) continue;
					seen.add(definition.label);
					definitions.push({ label: definition.label, source: definition.source, segmentIndex });
				}
			});
			return definitions;
		}
		function miopiikApplyLinkReferences(text, definitions, segmentIndex) {
			if (!Array.isArray(definitions) || definitions.length === 0) return text;
			const own = new Set(miopiikLinkDefinitions(text).map(definition => definition.label));
			// 整条消息首次出现的有效定义胜出：更早段落的定义即使本段同名也要前置到段首。
			const prepend = definitions.filter(definition => definition.segmentIndex < segmentIndex || !own.has(definition.label));
			if (prepend.length === 0) return text;
			const header = prepend.map(definition => definition.source).join("\n");
			// 幂等：本段开头已经是这些定义时不再重复前置。
			if (text === header || text.startsWith(header + "\n")) return text;
			return text === "" ? header : header + "\n\n" + text;
		}
		// 跨 token 完整性根修：原生 Markdown 先渲染完整文本（加粗/选择/阅读顺序保留），
		// 挂载后把叶子文本里的受信 token 原位嫁接（幂等，每个渲染帧执行一次）。
		function MiopiikGraftText(props) {
			const ref = ${react}.useRef(null);
			${react}.useLayoutEffect(() => {
				// 流式期间 React 每分片重渲，不做 DOM 突变；消息完成后一次性嫁接（稳态安全）。
				if (props.streaming === true || !miopiikEnabled()) return;
				const node = ref.current;
				if (node === null) return;
				const registry = miopiikRegistry();
				if (registry === null || typeof registry.graftInline !== "function") return;
				try {
					registry.graftInline(node);
				} catch {
					// 嫁接失败只影响受信 token 本身，原生文本保持原样
				}
			});
			return ${h}("div", {
				ref,
				style: { display: "contents" },
				children: ${h}(${primitives}.MarkdownText, props)
			});
		}
		function miopiikRenderText(text, markdownProps, key) {
			const props = { text, ...markdownProps };
			if (markdownProps.streaming !== true && text.includes("{{") && miopiikEnabled()) {
				try {
					const registry = miopiikRegistry();
					if (typeof registry?.segments === "function" && registry.segments(text).some(part => part.kind === "inline")) {
						return ${h}(MiopiikGraftText, props, key);
					}
				} catch {
					// 无法识别行内标记时保留原生 Markdown。
				}
			}
			return ${h}(${primitives}.MarkdownText, props, key);
		}
		const MiopiikBlockSegment = (0, ${react}.memo)(function MiopiikBlockSegment({ raw, lang, mode, labels, mentions, pathImages }) {
			const registry = miopiikRegistry();
			try {
				const node = lang === "html" && typeof registry.renderHtmlBlock === "function"
					? registry.renderHtmlBlock(raw)
					: mode === "live" ? registry.renderBlockStreaming?.(raw)
					: mode === "interrupted" ? registry.renderBlockInterrupted?.(raw)
					: registry.renderBlock(raw);
				return node ?? ${h}(${primitives}.MarkdownText, { text: raw, streaming: mode === "live", labels, fileMentions: mentions, pathImages });
			} catch (error) {
				// 局部降级：块渲染失败只影响这一段，交回纯文本
				return ${h}("span", { "data-miopiik-embed-fallback": String(error && error.message || error) }, raw);
			}
		});
${MARK_END}`
}

/**
 * 只替换 text 分支里的渲染语句：case 标签与 break 保持上游原样。
 * 无卡片单段路径直接把原生 props 交给 helper（含 textInteractionSource），
 * 多段路径给每个文本段都带 textInteractionSource，并补齐跨卡片缺失的引用定义。
 */
function renderReplacementSource({ jsx }) {
  const h = `(0, ${jsx}.jsx)`
  return `{
					const miopiikText = block.text;
					const miopiikSegments = miopiikBlockSegments(miopiikText, streaming) ?? [{ kind: "text", text: miopiikText }];
					const miopiikProps = { streaming, labels, fileMentions: mentions, pathImages, textInteractionSource };
					if (miopiikSegments.length === 1 && miopiikSegments[0].kind === "text") {
						rendered.push(miopiikRenderText(miopiikText, miopiikProps, i));
					} else {
						const miopiikRefs = miopiikLinkReferences(miopiikSegments);
						const miopiikNodes = [];
						let miopiikLive = false;
						miopiikSegments.forEach((part, partIndex) => {
							if (part.kind === "text") {
								if (part.text !== "") miopiikNodes.push(miopiikRenderText(miopiikApplyLinkReferences(part.text, miopiikRefs, partIndex), miopiikProps, i + ":" + partIndex));
								return;
							}
							const mode = part.open === true ? (streaming === true ? "live" : "interrupted") : undefined;
							if (mode === "live") miopiikLive = true;
							// 块组件必须独占整行，不能被外层 flex 压成窄卡片。
							miopiikNodes.push(${h}("div", {
								"data-miopiik-block-wrap": "1",
								style: { width: "100%", flexBasis: "100%", minWidth: 0 },
								children: ${h}(MiopiikBlockSegment, { raw: part.raw, lang: part.lang, mode, labels, mentions, pathImages })
							}, i + ":" + partIndex + ":block"));
						});
						rendered.push(${h}("div", {
							"data-miopiik-segments": "block",
							"data-miopiik-stream": miopiikLive ? "1" : undefined,
							style: { width: "100%", minWidth: 0 },
							children: miopiikNodes
						}, i));
					}
				}`
}

function syntaxCheck(source, label) {
  try {
    new vm.Script(source, { filename: label })
  } catch (error) {
    throw new ForkGeneratorError(`注入后语法校验失败（${label}）：${error.message}`, { cause: error })
  }
}

function hashText(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

/**
 * 已打过补丁的源码无法再用"原生渲染语句"锚点分析（text 分支已被替换）。
 * 这里用轻量分析复核：helper 标记、case 标签、reasoning 分支与别名是否齐全。
 */
export function analyzePatchedSource(source, { version = null } = {}) {
  const missing = []
  const analysis = {
    version,
    format: null,
    reactAlias: null,
    jsxAlias: null,
    primitivesAlias: null,
    keyName: null,
    caseLabel: null,
    propsSource: null,
    renderSource: null,
    ranges: {},
    missing,
    alreadyPatched: true,
  }
  const memo = /const\s+AssistantMarkdown\s*=\s*\(0,\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\.memo\)\(function\s+AssistantMarkdown/u.exec(source)
  if (memo === null) {
    missing.push(ASSISTANT_ANCHOR_LABEL)
    return analysis
  }
  analysis.reactAlias = memo[1]
  analysis.ranges.assistantStart = memo.index

  const helperStart = source.indexOf(MARK_BEGIN)
  const helperEnd = source.indexOf(MARK_END)
  if (helperStart < 0 || helperEnd < 0 || helperEnd < helperStart) {
    missing.push('miopiik helper 首尾标记')
  } else {
    const helper = source.slice(helperStart, helperEnd)
    const jsx = /\(0, ([A-Za-z_$][A-Za-z0-9_$]*)\.jsx\)\(/u.exec(helper)
    const primitives = /\(([A-Za-z_$][A-Za-z0-9_$]*)\.MarkdownText/u.exec(helper)
    if (jsx === null) missing.push('helper 内的 jsx runtime alias')
    else analysis.jsxAlias = jsx[1]
    if (primitives === null) missing.push('helper 内的 primitives 绑定名')
    else analysis.primitivesAlias = primitives[1]
  }

  const textCase = nextMatch(TEXT_CASE_PATTERN, source, memo.index + memo[0].length)
  if (textCase === null) {
    missing.push('AssistantMarkdown 内的 text 分支')
    return analysis
  }
  analysis.format = textCase.match[1] === '`' ? 'minified' : 'pretty'
  analysis.caseLabel = source.slice(textCase.index, textCase.end)
  analysis.ranges.textCaseStart = textCase.index
  analysis.ranges.caseBodyStart = textCase.end

  const reasoningCase = nextMatch(REASONING_CASE_PATTERN, source, textCase.end)
  if (reasoningCase === null) {
    missing.push('AssistantMarkdown 内的 reasoning 分支（case "reasoning":）')
  } else {
    const nextCase = nextMatch(NEXT_CASE_PATTERN, source, reasoningCase.end)
    analysis.ranges.reasoningStart = reasoningCase.index
    analysis.ranges.reasoningEnd = nextCase === null ? source.length : nextCase.index
  }

  const expectedFormat = SUPPORTED_VERSIONS[version]
  if (expectedFormat !== undefined && analysis.format !== expectedFormat) {
    missing.push(`构建格式与版本不匹配（${version} 期望 ${expectedFormat}，实际 ${analysis.format}）`)
  }
  return analysis
}

/**
 * 在内存里生成补丁后的源码，并校验：语法、reasoning 分支字节未改、case 标签/break 保持原样。
 * 任何失败都发生在写盘之前。
 */
export function patchSource(upstreamSource, { version = null, upstreamDir = '(memory)' } = {}) {
  if (upstreamSource.includes(MARK_BEGIN)) {
    const analysis = analyzePatchedSource(upstreamSource, { version })
    if (analysis.missing.length > 0) throw structureError({ upstreamDir, version, analysis })
    return {
      source: upstreamSource,
      alreadyPatched: true,
      analysis,
      helper: null,
      replacement: null,
      reasoningHash: null,
    }
  }
  const analysis = analyzeHostSource(upstreamSource, { version })
  if (analysis.missing.length > 0) throw structureError({ upstreamDir, version, analysis })

  const helper = helperSource({ react: analysis.reactAlias, jsx: analysis.jsxAlias, primitives: analysis.primitivesAlias })
  const replacement = renderReplacementSource({ jsx: analysis.jsxAlias })

  // 1) 只替换 text 分支的渲染语句；case 标签与 break 保持上游原样。
  const tail = upstreamSource.slice(analysis.ranges.renderEnd)
  if (!tail.trimStart().startsWith('break;')) {
    throw new ForkGeneratorError('补丁锚点异常：text 分支渲染语句之后的 break 不在预期位置', { upstreamDir, version })
  }
  const withReplacement = upstreamSource.slice(0, analysis.ranges.renderStart) + replacement + tail
  // 2) 在 AssistantMarkdown 定义紧前方注入 helper（上游字节顺序不变）。
  const assistantStart = withReplacement.indexOf('const AssistantMarkdown')
  if (assistantStart < 0) {
    throw structureError({ upstreamDir, version, analysis: { ...analysis, missing: ['const AssistantMarkdown 注入锚点'] } })
  }
  const patched = withReplacement.slice(0, assistantStart) + helper + '\n' + withReplacement.slice(assistantStart)

  syntaxCheck(patched, `${PKG_NAME} ${version ?? ''} lib/client.js (patched)`)

  // 3) 边界校验：按 analyzer 记录的原始偏移拼接，逐段证明"只插入了 helper、只替换了渲染语句"，
  //    其余字节（尤其 reasoning 分支）与上游完全一致。不对补丁后代码重跑上游形状分析。
  const insertedAt = analysis.ranges.assistantStart
  const shift = helper.length + 1 // helper + 一个换行
  const renderSpan = analysis.ranges.renderEnd - analysis.ranges.renderStart
  const renderDelta = replacement.length - renderSpan
  const prefix = upstreamSource.slice(0, insertedAt)
  const between = upstreamSource.slice(insertedAt, analysis.ranges.renderStart)
  const sourceTail = upstreamSource.slice(analysis.ranges.renderEnd)
  if (patched !== prefix + helper + '\n' + between + replacement + sourceTail) {
    throw new ForkGeneratorError('补丁拼接异常：结果不是"上游 + helper + 替换语句"的精确拼接', { upstreamDir, version })
  }
  if (!(insertedAt < analysis.ranges.textCaseStart && analysis.ranges.textCaseStart < analysis.ranges.renderStart)) {
    throw new ForkGeneratorError('补丁锚点顺序异常：text 分支不在 AssistantMarkdown 之后', { upstreamDir, version })
  }
  if (analysis.ranges.reasoningStart < analysis.ranges.renderEnd) {
    throw new ForkGeneratorError('补丁锚点顺序异常：reasoning 分支不在 text 分支之后', { upstreamDir, version })
  }
  // helper 只注入一次，且严格落在 analyzer 记录的 assistantStart。
  if (patched.indexOf(MARK_BEGIN) !== insertedAt || patched.lastIndexOf(MARK_BEGIN) !== insertedAt) {
    throw new ForkGeneratorError('helper 注入位置或多重注入异常', { upstreamDir, version })
  }
  const patchedRanges = {
    helperStart: insertedAt,
    helperEnd: insertedAt + helper.length,
    assistantStart: insertedAt + shift,
    textCaseStart: analysis.ranges.textCaseStart + shift,
    renderStart: analysis.ranges.renderStart + shift,
    renderEnd: analysis.ranges.renderStart + shift + replacement.length,
    reasoningStart: analysis.ranges.reasoningStart + shift + renderDelta,
    reasoningEnd: analysis.ranges.reasoningEnd + shift + renderDelta,
  }
  // case 标签与 break 保持上游原样（偏移随 helper 平移；text 分支在替换点之前）。
  if (patched.slice(patchedRanges.textCaseStart, patchedRanges.textCaseStart + analysis.caseLabel.length) !== analysis.caseLabel) {
    throw new ForkGeneratorError('补丁越界：text 分支 case 标签发生变化', { upstreamDir, version })
  }
  if (!patched.slice(patchedRanges.renderEnd).trimStart().startsWith('break;')) {
    throw new ForkGeneratorError('补丁越界：text 分支渲染语句后的 break 不复存在', { upstreamDir, version })
  }
  // reasoning 分支字节不变（位于未改动的 sourceTail 内），按原始字节与 hash 双重证明。
  const reasoningBefore = upstreamSource.slice(analysis.ranges.reasoningStart, analysis.ranges.reasoningEnd)
  const reasoningAfter = patched.slice(patchedRanges.reasoningStart, patchedRanges.reasoningEnd)
  if (reasoningBefore !== reasoningAfter || !sourceTail.includes(reasoningBefore)) {
    throw new ForkGeneratorError('补丁越界：reasoning 分支字节发生变化（应完全交还宿主原生所有权）', { upstreamDir, version })
  }

  return {
    source: patched,
    alreadyPatched: false,
    analysis: { ...analysis, version, helperShift: shift, patchedRanges },
    helper,
    replacement,
    reasoningHash: hashText(reasoningBefore),
    upstreamAnalysis: analysis,
    upstreamReasoning: reasoningBefore,
  }
}

// ---------------------------------------------------------------------------
// 锚点上下文补丁（minified 单行构建无法生成可审阅的整行 unified diff）
// ---------------------------------------------------------------------------

function anchorPatchText({ meta, upstreamDir, analysis, helper, replacement, reasoningHash }) {
  return [
    '# MiOpIIk IUI — ui-chat markdown-embeds patch（锚点上下文补丁，不是 unified diff）',
    '#',
    `# target  : ${PKG_NAME} ${meta.version}（${analysis.format} build）`,
    `# source  : ${PKG_NAME}/lib/client.js（版本从上游 package.json 读取）`,
    '# generate: node tools/fork-chat-embeds.mjs（MIOPIIK_DSH_DIR 指向对应版本的 DSH 安装；版本不匹配会明确失败）',
    '# method  : 压缩构建的 lib/client.js 是单行 ~500KB，整行 unified diff 不可审阅。',
    '#           这里给出精确锚点、原始 snippet 与替换 snippet；应用由生成器按锚点重建，',
    '#           不会对压缩源码做文本替换，因此也不提供行号。',
    `# support : ${SUPPORTED_LIST}`,
    `# captured: react=${analysis.reactAlias} jsx=${analysis.jsxAlias} primitives=${analysis.primitivesAlias} key=${analysis.keyName}`,
    '# invariants:',
    '#   - reasoning 分支字节未改（前后 sha256 一致），折叠边界与 ReasoningRow 原生所有权不变',
    '#   - text 分支 case 标签与 break 保持上游原样，只替换渲染语句',
    '#   - helper 注入后先经语法校验再落盘；node --check 通过',
    '',
    '# ============================================================================',
    '# change 1: 在 AssistantMarkdown 定义紧前方插入 helper',
    '# anchor  : const AssistantMarkdown = (0, <react>.memo)(function AssistantMarkdown(',
    '# inserted: 以下 helper（首尾标记 exact match）',
    '# ============================================================================',
    helper ?? '# (already patched: helper already present upstream)',
    '',
    '# ============================================================================',
    '# change 2: text 分支渲染语句',
    `# anchor  : ${analysis.caseLabel}`,
    '# original:',
    analysis.renderSource ?? '# (already patched)',
    '# replaced by:',
    replacement ?? '# (already patched)',
    '',
    '# ============================================================================',
    '# verification',
    '# ============================================================================',
    `# reasoning sha256: ${reasoningHash ?? '(already patched)'}`,
    '# node --check    : passed',
    '# check           : node tools/fork-chat-embeds.mjs --check → 分支一致',
    '',
  ].join('\n')
}

// ---------------------------------------------------------------------------
// fork 依赖链接与生成
// ---------------------------------------------------------------------------

/**
 * fork 目录是"另一个包"，Node 会从它自己向上找 node_modules；
 * 因此必须链到 DSH 安装的依赖树，否则 lib/index.js 会 ERR_MODULE_NOT_FOUND（如 @deepseek-ai/schemastery）。
 * 这个链接是生成物的一部分：重建 fork 时必须恢复，--check 只校验、不删除。
 */
function dependencyRoot(upstreamDir) {
  return resolve(upstreamDir, '..', '..')
}

function ensureDependencyLink(dir, upstreamDir, { create = true } = {}) {
  const link = join(dir, 'node_modules')
  const target = dependencyRoot(upstreamDir)
  if (create) {
    rmSync(link, { recursive: true, force: true })
    symlinkSync(target, link, 'dir')
  }
  const requireFromFork = createRequire(join(dir, 'lib', 'index.js'))
  const checks = ['@deepseek-ai/schemastery']
  const resolved = {}
  for (const name of checks) {
    try {
      resolved[name] = requireFromFork.resolve(name)
    } catch (error) {
      resolved[name] = `MISSING (${error.code})`
    }
  }
  return { link, target, present: existsSync(link), resolved }
}

/**
 * 写盘前的只读预检：依赖根必须存在且能解析宿主依赖，否则不创建任何 fork 目录。
 * 官方 tgz 解包目录（.dsh/tmp/pkgs/<name>/package）没有依赖根，会在这里明确失败。
 */
function preflightDependencies(upstreamDir) {
  const target = dependencyRoot(upstreamDir)
  if (!existsSync(target)) {
    throw new ForkGeneratorError(
      `上游缺少依赖根：${target} 不存在。请用完整的 DSH 安装（MIOPIIK_DSH_DIR）或隔离安装目录；` +
        '直接解包的 npm tgz 只适合检查源码/生成补丁，不适合构建 fork。',
      { upstreamDir, dependencyRoot: target },
    )
  }
  const requireFromUpstream = createRequire(join(upstreamDir, 'lib', 'index.js'))
  try {
    requireFromUpstream.resolve('@deepseek-ai/schemastery')
  } catch (error) {
    throw new ForkGeneratorError(`依赖预检失败：无法从 ${upstreamDir} 解析 @deepseek-ai/schemastery（${error.code ?? error.message}）`, {
      upstreamDir,
      dependencyRoot: target,
    })
  }
  return target
}

/** 同分区原子替换：先整目录 rename 到备份，再将 staged 目录 rename 到目标；失败自动回滚。 */
function swapDirectory(stage, target) {
  const backup = join(dirname(target), `.miopiik-fork-old-${process.pid}-${Date.now()}`)
  rmSync(backup, { recursive: true, force: true })
  let moved = false
  if (existsSync(target)) {
    renameSync(target, backup)
    moved = true
  }
  try {
    renameSync(stage, target)
  } catch (error) {
    if (moved) {
      try {
        renameSync(backup, target)
      } catch {
        // 回滚失败时抛出原始错误，至少保留备份目录路径供人工恢复
      }
    }
    throw new ForkGeneratorError(`原子替换 fork 失败：${error.message}`, { stage, target, backup })
  }
  if (moved) rmSync(backup, { recursive: true, force: true })
}

function assertOutputDirSafe(upstreamDir) {
  const absFork = resolve(forkDir)
  const absUpstream = resolve(upstreamDir)
  if (absFork === absUpstream || isInsideDir(absFork, absUpstream) || isInsideDir(absUpstream, absFork)) {
    throw new ForkGeneratorError(`输出目录不能与上游重叠：fork=${absFork} upstream=${absUpstream}`)
  }
}

/**
 * 生成/更新 fork。版本、结构、语法、依赖检查全部通过后才写盘；任何失败都不会留下半成品。
 * patch 只在目标版本是 committed patch 的 target（或显式给了 MIOPIIK_FORK_PATCH）时写出，
 * 避免本地 rc.1 回归把 alpha.4 的目标补丁覆盖掉。
 */
export function build(upstreamDir = resolveUpstreamDir(), options = {}) {
  const meta = readUpstreamPackage(upstreamDir)
  assertSupportedVersion(meta, upstreamDir)
  const source = readFileSync(join(upstreamDir, 'lib', 'client.js'), 'utf8')
  const result = patchSource(source, { version: meta.version, upstreamDir })
  preflightDependencies(upstreamDir)
  assertOutputDirSafe(upstreamDir)

  const explicitPatch = options.explicitPatch ?? Boolean(process.env.MIOPIIK_FORK_PATCH)
  const writePatch = explicitPatch || meta.version === PATCH_TARGET_VERSION
  const delta = result.alreadyPatched ? null : {
    helperBytes: result.helper.length,
    replacementBytes: result.replacement.length,
    upstreamBytes: source.length,
    patchedBytes: result.source.length,
  }
  const patchText = writePatch
    ? anchorPatchText({
        meta,
        upstreamDir,
        analysis: result.analysis,
        helper: result.helper,
        replacement: result.replacement,
        reasoningHash: result.reasoningHash,
      })
    : null
  const patchTemp = patchText === null ? null : join(dirname(patchPath), `.miopiik-patch-${process.pid}-${Date.now()}.tmp`)

  // 先在同分区的临时目录完整生成并校验；任何一步失败都只删掉临时目录，
  // 既有 fork（可能正被服务加载）与依赖链接保持原样。全部通过后才原子替换。
  const forkParent = dirname(forkDir)
  mkdirSync(forkParent, { recursive: true })
  const stage = mkdtempSync(join(forkParent, '.miopiik-fork-'))
  let swapped = false
  let deps
  try {
    cpSync(upstreamDir, stage, { recursive: true })
    writeFileSync(join(stage, 'lib', 'client.js'), result.source, 'utf8')
    // 语法自检（浏览器侧是普通 CommonJS 包装，node --check 可验语法）
    execFileSync(process.execPath, ['--check', join(stage, 'lib', 'client.js')], { stdio: 'pipe' })
    deps = ensureDependencyLink(stage, upstreamDir)
    if (Object.values(deps.resolved).some((value) => value.startsWith('MISSING'))) {
      throw new ForkGeneratorError(`fork 依赖解析失败：${JSON.stringify(deps.resolved)}（检查 ${deps.target} 是否存在）`, {
        dependencies: deps,
      })
    }
    if (patchText !== null) {
      mkdirSync(dirname(patchPath), { recursive: true })
      writeFileSync(patchTemp, patchText, 'utf8')
    }
    swapDirectory(stage, forkDir)
    swapped = true
    // 对外报告最终位置的链接（stage 已被 rename，旧路径不存在）
    deps = { ...deps, link: join(forkDir, 'node_modules') }
  } finally {
    if (!swapped) rmSync(stage, { recursive: true, force: true })
  }
  if (patchText !== null) {
    try {
      renameSync(patchTemp, patchPath)
    } catch (error) {
      throw new ForkGeneratorError(`fork 已更新，但补丁写入失败：${error.message}`, { patchPath })
    }
  }

  let patch = null
  let patchSkipped = null
  if (patchText !== null) {
    patch = {
      path: patchPath,
      bytes: patchText.length,
      format: 'anchor-context',
      targetVersion: meta.version,
      canonicalTarget: meta.version === PATCH_TARGET_VERSION,
    }
  } else {
    patchSkipped = `上游 ${meta.version} 不是 committed patch 的 target（${PATCH_TARGET_VERSION}）；本次不覆盖 ${patchPath}。显式设置 MIOPIIK_FORK_PATCH 可在任意版本写出锚点补丁。`
  }

  return {
    ok: true,
    package: PKG_NAME,
    version: meta.version,
    format: result.analysis.format,
    upstreamDir,
    forkDir,
    alreadyPatched: result.alreadyPatched,
    aliases: {
      react: result.analysis.reactAlias,
      jsx: result.analysis.jsxAlias,
      primitives: result.analysis.primitivesAlias,
      key: result.analysis.keyName,
    },
    textCaseLabel: result.analysis.caseLabel,
    reasoningUnchanged: true,
    reasoningHash: result.reasoningHash,
    delta,
    dependencies: deps,
    patch,
    patchSkipped,
  }
}

// ---------------------------------------------------------------------------
// --check：只读校验
// ---------------------------------------------------------------------------

/**
 * --check：只读校验。任何分支都不创建、不删除、不改写文件；
 * 缺少 DSH 安装或 fork 时按"无 fork 即无漂移"通过并给出明确提示。
 */
export function check() {
  const usingExplicitUpstream = process.env.MIOPIIK_UPSTREAM_DIR !== undefined && process.env.MIOPIIK_UPSTREAM_DIR !== ''
  const dshDir = resolveDshDir()
  if (!usingExplicitUpstream && !isDshInstalled(dshDir)) {
    console.log(`未找到 DSH 安装（${dshDir}）。没有宿主就没有 generated fork，也就没有可校验的漂移；--check 通过。可用 MIOPIIK_DSH_DIR 指向真实 DSH 安装，或用 MIOPIIK_UPSTREAM_DIR 指向 ui-chat 包目录。`)
    return { ok: true, mode: 'no-dsh', dshDir }
  }
  if (!forkReady()) {
    console.log(`未找到 fork（${forkDir}；生成物、不入库），无 fork 即无漂移；--check 通过。需要内联渲染时再运行 node tools/fork-chat-embeds.mjs。`)
    return { ok: true, mode: 'no-fork', dshDir }
  }
  const upstreamDir = usingExplicitUpstream ? resolveExplicitUpstreamDir(process.env.MIOPIIK_UPSTREAM_DIR) : resolveUpstreamDir(dshDir)
  const meta = readUpstreamPackage(upstreamDir)
  assertSupportedVersion(meta, upstreamDir)
  const upstream = readFileSync(join(upstreamDir, 'lib', 'client.js'), 'utf8')
  const result = patchSource(upstream, { version: meta.version, upstreamDir })
  const current = readFileSync(join(forkDir, 'lib', 'client.js'), 'utf8')
  // 只读校验：绝不创建/删除任何东西（尤其是正在被服务加载的 fork 与其依赖链接）
  const deps = ensureDependencyLink(forkDir, upstreamDir, { create: false })
  const problems = []
  if (current !== result.source) problems.push('分支与上游/补丁不一致，请运行 node tools/fork-chat-embeds.mjs')
  if (deps.present !== true) problems.push('fork 缺少 node_modules 依赖链接，请重新生成')
  if (Object.values(deps.resolved).some((value) => value.startsWith('MISSING'))) problems.push('fork 依赖解析失败')
  if (problems.length > 0) {
    console.error(problems.join('；'))
    return { ok: false, mode: 'drift', problems, version: meta.version, format: result.analysis.format }
  }
  console.log(`分支一致（${meta.version} / ${result.analysis.format}）`)
  return {
    ok: true,
    mode: 'in-sync',
    version: meta.version,
    format: result.analysis.format,
    aliases: { react: result.analysis.reactAlias, jsx: result.analysis.jsxAlias, primitives: result.analysis.primitivesAlias },
    upstreamDir,
    forkDir,
  }
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function reportError(error) {
  if (error instanceof ForkGeneratorError) {
    console.error(error.message)
    process.exitCode = 1
    return
  }
  console.error(error?.stack ?? String(error))
  process.exitCode = 1
}

function main() {
  try {
    if (process.argv.includes('--check')) {
      if (!check().ok) process.exitCode = 1
      return
    }
    const usingExplicitUpstream = process.env.MIOPIIK_UPSTREAM_DIR !== undefined && process.env.MIOPIIK_UPSTREAM_DIR !== ''
    const dshDir = resolveDshDir()
    if (!usingExplicitUpstream && !isDshInstalled(dshDir)) {
      console.error(`生成 fork 需要真实 DSH 安装，但未找到：${dshDir}`)
      console.error('请用 MIOPIIK_DSH_DIR 指向 DSH 安装目录（通常是 `npm root -g`/@deepseek-ai/dsh），或先安装 DSH；也可用 MIOPIIK_UPSTREAM_DIR 指向完整的 ui-chat 包目录。')
      process.exitCode = 1
      return
    }
    const upstreamDir = usingExplicitUpstream ? resolveExplicitUpstreamDir(process.env.MIOPIIK_UPSTREAM_DIR) : resolveUpstreamDir(dshDir)
    const result = build(upstreamDir)
    console.log(JSON.stringify(result, null, 2))
  } catch (error) {
    reportError(error)
  }
}

const invokedDirectly = process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url
if (invokedDirectly) main()
