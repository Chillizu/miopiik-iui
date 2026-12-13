import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

import { splitTrustedBlocks, splitTrustedMarkdown } from '../shared/markdown-segments.js'
import {
  MARK_BEGIN,
  PATCH_TARGET_VERSION,
  SUPPORTED_VERSIONS,
  analyzeHostSource,
  isDshInstalled,
  patchSource,
  resolveUpstreamDir,
} from '../tools/fork-chat-embeds.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const cli = join(root, 'tools', 'fork-chat-embeds.mjs')
const tmpRoot = join(root, '.dsh', 'tmp', 'fork-generator-test')
const fakesRoot = join(tmpRoot, 'fakes')

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function cleanDir(dir) {
  rmSync(dir, { recursive: true, force: true })
}

/** 用 spawnSync 跑 CLI，显式清掉外部环境变量，避免本机 DSH/临时包串扰。 */
function runCli(args, { dshDir, upstreamDir, fork, patch } = {}) {
  const env = { ...process.env }
  for (const key of ['MIOPIIK_DSH_DIR', 'MIOPIIK_UPSTREAM_DIR', 'MIOPIIK_FORK_DIR', 'MIOPIIK_FORK_PATCH']) delete env[key]
  if (dshDir !== undefined) env.MIOPIIK_DSH_DIR = dshDir
  if (upstreamDir !== undefined) env.MIOPIIK_UPSTREAM_DIR = upstreamDir
  if (fork !== undefined) env.MIOPIIK_FORK_DIR = fork
  if (patch !== undefined) env.MIOPIIK_FORK_PATCH = patch
  return spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8', env })
}

function runCliOk(args, options) {
  const result = runCli(args, options)
  assert.equal(result.status, 0, `CLI 失败（exit ${result.status}）：\n${result.stderr}\n${result.stdout}`)
  return result
}

function buildJson(args, options) {
  const result = runCliOk(args, options)
  try {
    return JSON.parse(result.stdout)
  } catch (error) {
    assert.fail(`生成器 stdout 不是 JSON：${error.message}\n${result.stdout}\n${result.stderr}`)
  }
}

function checkNodeCheck(file) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' })
  assert.equal(result.status, 0, `node --check 失败：${result.stderr}`)
}

function leftoverStagingDirs(parent) {
  if (!existsSync(parent)) return []
  return readdirSync(parent).filter((name) => name.startsWith('.miopiik-'))
}

// ---------------------------------------------------------------------------
// 合成 fake DSH 安装（自包含，干净 clone / CI 无需真实宿主）
// ---------------------------------------------------------------------------

function prettyClientSource() {
  return `const react = require("react");
const react_jsx_runtime = require("react/jsx-runtime");
const _deepseek_ai_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");
function ProcessReasoning({ children }) { return children; }
const AssistantMarkdown = (0, react.memo)(function AssistantMarkdown({ blocks, streaming, textInteractionSource = false, interrupted, loadImage, groupPart, useDisclosure, reasoningHidden = false, usePresentation, revealProcess, mentions, renderSlot, useGroupAction, t }) {
	const labels = {};
	const pathImages = {};
	const last = blocks.length - 1;
	const rendered = [];
	for (let i = 0; i < blocks.length; i++) {
		const block = blocks[i];
		if (block === void 0) continue;
		switch (block.kind) {
			case "text":
				rendered.push((0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.MarkdownText, {
					text: block.text,
					streaming,
					labels,
					fileMentions: mentions,
					pathImages,
					textInteractionSource
				}, i));
				break;
			case "reasoning":
				if (block.text.trim() === "") break;
				rendered.push((0, react_jsx_runtime.jsx)(ProcessReasoning, {
					hidden: reasoningHidden,
					children: block.text
				}, i));
				break;
			case "image": {
				rendered.push((0, react_jsx_runtime.jsx)("img", {}, i));
				break;
			}
			default:
				rendered.push((0, react_jsx_runtime.jsx)("pre", {}, i));
		}
	}
	return (0, react_jsx_runtime.jsx)("div", { children: rendered });
});
`
}

function minifiedClientSource({ reactAlias = '_react', jsxAlias = '_jsx', primitivesAlias = '_prim' } = {}) {
  return `const ${reactAlias}=require("react");const ${jsxAlias}=require("react/jsx-runtime");const ${primitivesAlias}=require("@deepseek-ai/dsh-client-ui-primitives");function ProcessReasoning({children}){return children}const AssistantMarkdown=(0,${reactAlias}.memo)(function AssistantMarkdown({blocks,streaming,textInteractionSource=false,interrupted,loadImage,groupPart,useDisclosure,reasoningHidden=false,usePresentation,revealProcess,mentions,renderSlot,useGroupAction,t}){const labels={};const pathImages={};const last=blocks.length-1;const rendered=[];for(let i=0;i<blocks.length;i++){const block=blocks[i];if(block===void 0)continue;switch(block.kind){case\`text\`:rendered.push((0,${jsxAlias}.jsx)(${primitivesAlias}.MarkdownText,{text:block.text,streaming,labels,fileMentions:mentions,pathImages,textInteractionSource},i));break;case\`reasoning\`:if(block.text.trim()===\`\`)break;rendered.push((0,${jsxAlias}.jsx)(ProcessReasoning,{hidden:reasoningHidden,children:block.text},i));break;case\`image\`:{rendered.push((0,${jsxAlias}.jsx)(\`img\`,{},i));break}default:rendered.push((0,${jsxAlias}.jsx)(\`pre\`,{},i))}}return(0,${jsxAlias}.jsx)(\`div\`,{children:rendered})});
`
}

/**
 * 构造一个自包含 fake DSH 安装：
 *   <base>/package.json
 *   <base>/node_modules/@deepseek-ai/dsh-client-ui-chat/{package.json,lib/{index.js,client.js}}
 *   <base>/node_modules/@deepseek-ai/schemastery/{package.json,index.cjs}
 */
function createFakeDsh(name, { version, format, mutateSource } = {}) {
  const base = join(fakesRoot, name)
  cleanDir(base)
  const pkgDir = join(base, 'node_modules', '@deepseek-ai', 'dsh-client-ui-chat')
  const schemaDir = join(base, 'node_modules', '@deepseek-ai', 'schemastery')
  mkdirSync(join(pkgDir, 'lib'), { recursive: true })
  mkdirSync(schemaDir, { recursive: true })
  writeFileSync(join(base, 'package.json'), JSON.stringify({ name: 'fake-dsh', version: '0.0.0', private: true }))
  writeFileSync(join(schemaDir, 'package.json'), JSON.stringify({ name: '@deepseek-ai/schemastery', version: '0.0.0', main: 'index.cjs' }))
  writeFileSync(join(schemaDir, 'index.cjs'), 'module.exports = {}\n')
  writeFileSync(
    join(pkgDir, 'package.json'),
    JSON.stringify({ name: '@deepseek-ai/dsh-client-ui-chat', version, type: 'module', main: 'lib/index.js' }),
  )
  writeFileSync(join(pkgDir, 'lib', 'index.js'), 'export {}\n')
  let source = format === 'pretty' ? prettyClientSource() : minifiedClientSource()
  if (mutateSource !== undefined) source = mutateSource(source)
  writeFileSync(join(pkgDir, 'lib', 'client.js'), source)
  return { base, dshDir: base, packageDir: pkgDir, version, format }
}

/**
 * 用官方 tgz 解包目录构造自包含安装（npm 包 + schemastery stub），
 * 不依赖本机 iso 安装（它们可能被其他会话/浏览器验证重定向或污染）。
 */
function createOfficialInstall(label, sourcePackageDir) {
  const base = join(tmpRoot, `official-${label}`)
  cleanDir(base)
  const pkgDir = join(base, 'node_modules', '@deepseek-ai', 'dsh-client-ui-chat')
  const schemaDir = join(base, 'node_modules', '@deepseek-ai', 'schemastery')
  mkdirSync(schemaDir, { recursive: true })
  writeFileSync(join(base, 'package.json'), JSON.stringify({ name: 'fake-dsh', version: '0.0.0', private: true }))
  writeFileSync(join(schemaDir, 'package.json'), JSON.stringify({ name: '@deepseek-ai/schemastery', version: '0.0.0', main: 'index.cjs' }))
  writeFileSync(join(schemaDir, 'index.cjs'), 'module.exports = {}\n')
  cpSync(sourcePackageDir, pkgDir, { recursive: true })
  return { base, dshDir: base, packageDir: pkgDir }
}

// ---------------------------------------------------------------------------
// 补丁后 fork 的渲染探针：在 vm 里跑既有「注入 helper + text 分支」模式
// ---------------------------------------------------------------------------

function loadPatchedRender(forkDirectory) {
  const client = readFileSync(join(forkDirectory, 'lib', 'client.js'), 'utf8')
  const helperStart = client.indexOf(MARK_BEGIN)
  assert.ok(helperStart >= 0, 'fork 缺少 helper 起始标记')
  const assistantStart = client.indexOf('const AssistantMarkdown', helperStart)
  assert.ok(assistantStart > helperStart, 'fork 缺少 AssistantMarkdown')
  const helper = client.slice(helperStart, assistantStart)

  const casePattern = /case\s*(["'`])text\1\s*:/gu
  casePattern.lastIndex = assistantStart
  const caseMatch = casePattern.exec(client)
  assert.ok(caseMatch, 'fork 缺少 text 分支')
  const bodyStart = casePattern.lastIndex
  const reasoningPattern = /case\s*(["'`])reasoning\1\s*:/gu
  reasoningPattern.lastIndex = bodyStart
  const reasoningMatch = reasoningPattern.exec(client)
  assert.ok(reasoningMatch, 'fork 缺少 reasoning 分支')

  const memo = /const\s+AssistantMarkdown\s*=\s*\(0,\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\.memo\)/u.exec(client)
  const jsx = /\(0, ([A-Za-z_$][A-Za-z0-9_$]*)\.jsx\)\(/u.exec(helper)
  const primitives = /\(([A-Za-z_$][A-Za-z0-9_$]*)\.MarkdownText/u.exec(helper)
  assert.ok(memo !== null && jsx !== null && primitives !== null, 'fork 中无法重新捕获宿主标识符')

  return {
    client,
    helper,
    caseLabel: caseMatch[0],
    caseBody: client.slice(bodyStart, reasoningMatch.index),
    reactAlias: memo[1],
    jsxAlias: jsx[1],
    primitivesAlias: primitives[1],
  }
}

function createRenderer(forkDirectory, registry, hooks = {}) {
  const patched = loadPatchedRender(forkDirectory)
  // 每次求值都用新 context：helper 里的 const/function 声明不能在同一 context 重复执行。
  const makeContext = () => ({
    [patched.reactAlias]: {
      memo: (component) => component,
      useRef: hooks.useRef ?? (() => ({ current: {} })),
      useLayoutEffect: hooks.useLayoutEffect ?? ((effect) => effect()),
    },
    [patched.jsxAlias]: { jsx: (type, props, key) => ({ type, props, key }) },
    [patched.primitivesAlias]: { MarkdownText: 'markdown' },
    __miopiikMarkdownEmbeds: registry,
  })
  const renderText = runInNewContext(
    `${patched.helper}
    (function render(text, streaming) {
      const block = { kind: "text", text };
      const labels = {}, mentions = [], pathImages = {}, rendered = [], i = 0, textInteractionSource = true;
      switch (block.kind) { ${patched.caseLabel} ${patched.caseBody} }
      return rendered;
    })`,
    makeContext(),
  )
  const render = (text, streaming) => renderText(text, streaming)
  render.run = (expression) => runInNewContext(`${patched.helper}\n(${expression})`, makeContext())
  return render
}

function reasoningBytes(client) {
  const assistantStart = client.indexOf('const AssistantMarkdown')
  const pattern = /case\s*(["'`])reasoning\1\s*:/gu
  pattern.lastIndex = assistantStart
  const match = pattern.exec(client)
  assert.ok(match, '找不到 reasoning 分支')
  const nextPattern = /case\s*(["'`])[A-Za-z-]+\1\s*:/gu
  nextPattern.lastIndex = pattern.lastIndex
  const next = nextPattern.exec(client)
  return client.slice(match.index, next === null ? match.index + 2000 : next.index)
}

const CARD_TEXT =
  '前文 [甲][a]\n\n```iui\n<ui fallback="示例"><metric label="A" value="1"/></ui>\n```\n\n后文 [乙][b]\n\n[a]: https://example.com/a\n[b]: https://example.com/b'

// ---------------------------------------------------------------------------
// 生成器结构 / 幂等 / 只读
// ---------------------------------------------------------------------------

test('pretty 夹具：动态捕获别名、只替换 text 分支渲染语句、reasoning 字节未改', () => {
  const fake = createFakeDsh('pretty', { version: '0.2.2-rc.1', format: 'pretty' })
  const fork = join(tmpRoot, 'fork-pretty')
  const patch = join(tmpRoot, 'patch-pretty.patch')
  cleanDir(fork)
  rmSync(patch, { force: true })
  const json = buildJson([], { dshDir: fake.dshDir, fork, patch })
  assert.equal(json.version, '0.2.2-rc.1')
  assert.equal(json.format, 'pretty')
  assert.deepEqual(json.aliases, { react: 'react', jsx: 'react_jsx_runtime', primitives: '_deepseek_ai_dsh_client_ui_primitives', key: 'i' })
  assert.equal(json.textCaseLabel, 'case "text":')
  assert.equal(json.reasoningUnchanged, true)
  assert.equal(json.patch.format, 'anchor-context')
  assert.equal(json.patch.path, patch)
  assert.equal(json.patch.canonicalTarget, false)
  checkNodeCheck(join(fork, 'lib', 'client.js'))
  assert.equal(lstatSync(join(fork, 'node_modules')).isSymbolicLink(), true, 'fork 必须恢复 node_modules 依赖链接')
  assert.equal(existsSync(join(fork, 'node_modules', '@deepseek-ai', 'schemastery')), true)

  const upstream = readFileSync(join(fake.packageDir, 'lib', 'client.js'), 'utf8')
  const patched = readFileSync(join(fork, 'lib', 'client.js'), 'utf8')
  // reasoning 分支逐字节一致
  assert.equal(reasoningBytes(patched), reasoningBytes(upstream), 'reasoning 分支必须保持上游字节')
  // case 标签原样，break 仍在
  assert.match(patched, /case "text":\s*\{/u)
  assert.match(patched, /\}\n\t\t\t\tbreak;/u)
  // 其余字节一致：去掉 helper 与替换后的渲染语句即可还原上游
  assert.equal(patched.includes('data-miopiik-embed-fallback'), true)
  assert.equal(patched.includes('includeOpenIui'), true)
  assert.equal(patched.includes('renderHtmlBlock'), true)
  assert.equal(patched.includes('MiopiikGraftText'), true)
  assert.equal(patched.includes('graftInline'), true)

  const patchText = readFileSync(patch, 'utf8')
  assert.match(patchText, /anchor-context|锚点上下文/u)
  assert.match(patchText, /target\s*:\s*@deepseek-ai\/dsh-client-ui-chat 0\.2\.2-rc\.1/u)
  assert.match(patchText, /miopiik:markdown-embeds/u)
  assert.match(patchText, /textInteractionSource/u)
})

test('生成器幂等：重复生成结果一致，--check 只读且不重建依赖链接', () => {
  const fake = createFakeDsh('pretty-idempotent', { version: '0.2.2-rc.1', format: 'pretty' })
  const fork = join(tmpRoot, 'fork-idempotent')
  const patch = join(tmpRoot, 'patch-idempotent.patch')
  cleanDir(fork)
  rmSync(patch, { force: true })
  const first = buildJson([], { dshDir: fake.dshDir, fork, patch })
  const firstClient = readFileSync(join(fork, 'lib', 'client.js'), 'utf8')
  const firstPatch = readFileSync(patch, 'utf8')

  const second = buildJson([], { dshDir: fake.dshDir, fork, patch })
  assert.equal(second.reasoningHash, first.reasoningHash)
  assert.equal(readFileSync(join(fork, 'lib', 'client.js'), 'utf8'), firstClient, '重复生成必须得到相同字节')
  assert.equal(readFileSync(patch, 'utf8'), firstPatch, '重复生成的补丁必须相同')
  assert.ok(leftoverStagingDirs(tmpRoot).length === 0, '生成后不应残留临时目录')

  const linkBefore = lstatSync(join(fork, 'node_modules'))
  const check = runCliOk(['--check'], { dshDir: fake.dshDir, fork, patch })
  assert.match(check.stdout, /分支一致/u)
  assert.match(check.stdout, /0\.2\.2-rc\.1/u)
  assert.equal(readFileSync(join(fork, 'lib', 'client.js'), 'utf8'), firstClient, '--check 不得改写 fork')
  assert.equal(lstatSync(join(fork, 'node_modules')).ino, linkBefore.ino, '--check 不得删除/重建依赖链接')
})

test('minified 夹具：别名全部动态捕获（不写死宿主标识符）', () => {
  const fake = createFakeDsh('minified', { version: '0.2.3-alpha.4', format: 'minified' })
  const fork = join(tmpRoot, 'fork-minified')
  const patch = join(tmpRoot, 'patch-minified.patch')
  cleanDir(fork)
  rmSync(patch, { force: true })
  const json = buildJson([], { dshDir: fake.dshDir, fork, patch })
  assert.equal(json.version, '0.2.3-alpha.4')
  assert.equal(json.format, 'minified')
  assert.deepEqual(json.aliases, { react: '_react', jsx: '_jsx', primitives: '_prim', key: 'i' })
  assert.equal(json.textCaseLabel, 'case`text`:')
  checkNodeCheck(join(fork, 'lib', 'client.js'))

  const patched = readFileSync(join(fork, 'lib', 'client.js'), 'utf8')
  assert.match(patched, /\(0, _jsx\.jsx\)\(_prim\.MarkdownText/u, '注入代码必须使用捕获到的宿主别名')
  assert.equal(reasoningBytes(patched), reasoningBytes(readFileSync(join(fake.packageDir, 'lib', 'client.js'), 'utf8')))
  assert.match(readFileSync(patch, 'utf8'), /captured: react=_react jsx=_jsx primitives=_prim key=i/u)
})

test('0.3.0-rc.1 紧凑构建：无空格 memo 包装与反引号 case 仍按 minified 识别', () => {
  const fake = createFakeDsh('compact-030', { version: '0.3.0-rc.1', format: 'minified' })
  const fork = join(tmpRoot, 'fork-compact-030')
  const patch = join(tmpRoot, 'patch-compact-030.patch')
  cleanDir(fork)
  rmSync(patch, { force: true })
  const json = buildJson([], { dshDir: fake.dshDir, fork, patch })
  assert.equal(json.version, '0.3.0-rc.1')
  assert.equal(json.format, 'minified')
  assert.equal(json.textCaseLabel, 'case`text`:')
  assert.equal(json.reasoningUnchanged, true)
  assert.equal(json.patch.targetVersion, '0.3.0-rc.1')
  assert.equal(json.patch.canonicalTarget, PATCH_TARGET_VERSION === '0.3.0-rc.1')
  checkNodeCheck(join(fork, 'lib', 'client.js'))
  assert.match(
    readFileSync(patch, 'utf8'),
    new RegExp(`target\\s*:\\s*@deepseek-ai/dsh-client-ui-chat 0\\.3\\.0-rc\\.1`, 'u'),
  )
  const check = runCliOk(['--check'], { dshDir: fake.dshDir, fork, patch })
  assert.match(check.stdout, /分支一致/u)
  assert.match(check.stdout, /0\.3\.0-rc\.1/u)
})

test('版本与构建格式错配：明确报错，不把 pretty 源码当成 minified 版本处理', () => {
  const fake = createFakeDsh('format-mismatch', { version: '0.3.0-rc.1', format: 'pretty' })
  const fork = join(tmpRoot, 'fork-format-mismatch')
  const patch = join(tmpRoot, 'patch-format-mismatch.patch')
  cleanDir(fork)
  rmSync(patch, { force: true })
  const result = runCli([], { dshDir: fake.dshDir, fork, patch })
  assert.notEqual(result.status, 0, '格式与版本不匹配必须失败')
  assert.match(result.stderr, /构建格式与版本不匹配/u)
  assert.match(result.stderr, /0\.3\.0-rc\.1/u)
  assert.equal(existsSync(fork), false, '失败时不得创建 fork')
  assert.equal(existsSync(patch), false, '失败时不得创建补丁')
})

test('unsupported 版本：明确报错（版本 + 支持清单）且不写任何半成品', () => {
  const fake = createFakeDsh('unsupported', { version: '0.2.2-rc.4', format: 'pretty' })
  const fork = join(tmpRoot, 'fork-unsupported')
  const patch = join(tmpRoot, 'patch-unsupported.patch')
  cleanDir(fork)
  rmSync(patch, { force: true })
  const result = runCli([], { dshDir: fake.dshDir, fork, patch })
  assert.notEqual(result.status, 0, '不支持的版本必须失败')
  assert.match(result.stderr, /不支持的上游版本/u)
  assert.match(result.stderr, /0\.2\.2-rc\.4/u)
  for (const version of Object.keys(SUPPORTED_VERSIONS)) assert.match(result.stderr, new RegExp(version.replace(/\./gu, '\\.')))
  assert.equal(existsSync(fork), false, '失败时不得创建 fork')
  assert.equal(existsSync(patch), false, '失败时不得创建补丁')
})

test('结构缺失：明确列出缺失锚点，且保护既有 fork 与补丁不被破坏', () => {
  const good = createFakeDsh('structure-good', { version: '0.2.2-rc.1', format: 'pretty' })
  const fork = join(tmpRoot, 'fork-structure')
  const patch = join(tmpRoot, 'patch-structure.patch')
  cleanDir(fork)
  rmSync(patch, { force: true })
  buildJson([], { dshDir: good.dshDir, fork, patch })
  const before = readFileSync(join(fork, 'lib', 'client.js'), 'utf8')
  const beforePatch = readFileSync(patch, 'utf8')
  const linkIno = lstatSync(join(fork, 'node_modules')).ino

  const broken = createFakeDsh('structure-broken', {
    version: '0.2.2-rc.1',
    format: 'pretty',
    mutateSource: (source) =>
      source.replace(
        'rendered.push((0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.MarkdownText, {',
        'rendered.push((renderHelper)(_deepseek_ai_dsh_client_ui_primitives.MarkdownText, {',
      ),
  })
  const result = runCli([], { dshDir: broken.dshDir, fork, patch })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /缺失锚点/u)
  assert.match(result.stderr, /0\.2\.2-rc\.1/u)
  assert.match(result.stderr, /jsx 调用形状/u)
  assert.equal(readFileSync(join(fork, 'lib', 'client.js'), 'utf8'), before, '失败时既有 fork 必须原样保留')
  assert.equal(readFileSync(patch, 'utf8'), beforePatch, '失败时既有补丁必须原样保留')
  assert.equal(lstatSync(join(fork, 'node_modules')).ino, linkIno, '失败时依赖链接不得被删除/重建')
  assert.equal(leftoverStagingDirs(tmpRoot).length, 0, '失败时不得残留临时目录')
})

test('analyzeHostSource：pretty 与 minified 使用同一套 offset 记录', () => {
  const fakePretty = createFakeDsh('analyze-pretty', { version: '0.2.2-rc.1', format: 'pretty' })
  const pretty = analyzeHostSource(readFileSync(join(fakePretty.packageDir, 'lib', 'client.js'), 'utf8'), { version: '0.2.2-rc.1' })
  assert.deepEqual(pretty.missing, [])
  assert.equal(pretty.format, 'pretty')
  assert.ok(pretty.ranges.assistantStart < pretty.ranges.textCaseStart)
  assert.ok(pretty.ranges.renderStart < pretty.ranges.renderEnd)
  assert.ok(pretty.ranges.renderEnd <= pretty.ranges.reasoningStart)
  assert.match(pretty.renderSource, /^rendered\.push\(/u)
  assert.equal(pretty.keyName, 'i')

  const fakeMin = createFakeDsh('analyze-minified', { version: '0.2.3-alpha.4', format: 'minified' })
  const min = analyzeHostSource(readFileSync(join(fakeMin.packageDir, 'lib', 'client.js'), 'utf8'), { version: '0.2.3-alpha.4' })
  assert.deepEqual(min.missing, [])
  assert.equal(min.format, 'minified')
  assert.equal(min.caseLabel, 'case`text`:')
  assert.ok(min.ranges.assistantStart < min.ranges.textCaseStart)
  assert.ok(min.ranges.renderStart < min.ranges.renderEnd)
  assert.ok(min.ranges.renderEnd <= min.ranges.reasoningStart)

  // patchSource 对 fake 源同样可用（不依赖真实宿主）
  const patchedPretty = patchSource(readFileSync(join(fakePretty.packageDir, 'lib', 'client.js'), 'utf8'), { version: '0.2.2-rc.1' })
  const patchedMin = patchSource(readFileSync(join(fakeMin.packageDir, 'lib', 'client.js'), 'utf8'), { version: '0.2.3-alpha.4' })
  assert.equal(patchedPretty.source.includes(MARK_BEGIN), true)
  assert.equal(patchedMin.source.includes(MARK_BEGIN), true)
})

// ---------------------------------------------------------------------------
// MIO-57：宿主补丁行为（分段路径 / 原生交互 / 引用式链接 / reasoning 不动）
// ---------------------------------------------------------------------------

function segmentRegistry(extra = {}) {
  return {
    segmentsBlocks: splitTrustedBlocks,
    renderBlock: (raw) => `block:${raw}`,
    ...extra,
  }
}

test('多段路径：每个 MarkdownText 都收到 textInteractionSource，卡片两侧引用定义都能解析', () => {
  const fake = createFakeDsh('mio57', { version: '0.2.3-alpha.4', format: 'minified' })
  const fork = join(tmpRoot, 'fork-mio57')
  cleanDir(fork)
  buildJson([], { dshDir: fake.dshDir, fork, patch: join(tmpRoot, 'patch-mio57.patch') })
  const render = createRenderer(fork, segmentRegistry())

  const rendered = render(CARD_TEXT, false)
  assert.equal(rendered.length, 1)
  const wrapper = rendered[0]
  assert.equal(wrapper.props['data-miopiik-segments'], 'block')
  const nodes = wrapper.props.children
  assert.equal(nodes.length, 3)

  const [before, blockWrap, after] = nodes
  assert.equal(before.type, 'markdown')
  assert.equal(before.props.textInteractionSource, true, '卡片前文本段必须保留原生文本交互源')
  assert.equal(after.type, 'markdown')
  assert.equal(after.props.textInteractionSource, true, '卡片后文本段必须保留原生文本交互源')

  // 卡片前引用 [甲][a]：定义在卡片另一侧，必须前置到该段开头（不可见、空行分隔）
  assert.ok(before.props.text.startsWith('[a]: https://example.com/a\n[b]: https://example.com/b\n\n前文 [甲][a]'), before.props.text)
  // 卡片后文本段自带定义，不得重复前置（幂等）
  assert.equal(after.props.text, '\n\n后文 [乙][b]\n\n[a]: https://example.com/a\n[b]: https://example.com/b')

  // 块组件仍在两段之间，且走 registry.renderBlock
  const blockElement = blockWrap.props.children
  assert.equal(blockWrap.props['data-miopiik-block-wrap'], '1')
  const expectedRaw = splitTrustedBlocks(CARD_TEXT).find((part) => part.kind === 'block').raw
  assert.equal(blockElement.type(blockElement.props), `block:${expectedRaw}`)

  // 流式态同样成立
  const streaming = render(CARD_TEXT, true)
  const streamingNodes = streaming[0].props.children
  assert.equal(streamingNodes[0].props.textInteractionSource, true)
  assert.equal(streamingNodes[2].props.textInteractionSource, true)
  assert.ok(streamingNodes[0].props.text.startsWith('[a]: https://example.com/a'))
})

test('引用定义收集：排除围栏代码/缩进代码，按 label 归一化去重且幂等', () => {
  const fake = createFakeDsh('mio57-refs', { version: '0.2.2-rc.1', format: 'pretty' })
  const fork = join(tmpRoot, 'fork-mio57-refs')
  cleanDir(fork)
  buildJson([], { dshDir: fake.dshDir, fork, patch: join(tmpRoot, 'patch-mio57-refs.patch') })
  const render = createRenderer(fork, segmentRegistry())

  // 围栏代码里的 [c]: 不是定义，不能前置到任何文本段
  const fenced = '前文 [甲][a]\n\n```iui\n<ui fallback="f"></ui>\n```\n\n后文 [乙][c]\n\n```js\n[c]: https://evil.example/c\n```'
  const fencedNodes = render(fenced, false)[0].props.children
  assert.ok(!fencedNodes[0].props.text.includes('[c]:'), '围栏代码里的定义不得被收集')
  assert.ok(fencedNodes[2].props.text.includes('```js'), '代码围栏原样保留')
  assert.ok(!fencedNodes[2].props.text.startsWith('[c]:'))

  // 缩进代码里的定义同样不算
  const indented = '前文 [甲][a]\n\n```iui\n<ui fallback="f"></ui>\n```\n\n后文 [乙][d]\n\n    [d]: https://evil.example/d'
  const indentedNodes = render(indented, false)[0].props.children
  assert.ok(!indentedNodes[0].props.text.includes('[d]:'))

  // label 归一化：大小写不敏感、去多余空白，首次出现优先
  const segments = splitTrustedBlocks('[A  B]: https://one.example/x\n\n前文\n\n```iui\n<ui fallback="f"></ui>\n```\n\n后文 [x][a b]\n\n[a b]: https://two.example/x')
  const definitions = render.run(`miopiikLinkReferences(${JSON.stringify(segments)})`)
  assert.equal(definitions.length, 1, '同一 label 只保留首次定义')
  assert.equal(definitions[0].label, 'a b')
  assert.equal(definitions[0].source, '[A  B]: https://one.example/x')

  const first = render.run(`miopiikApplyLinkReferences("[x][a b]", ${JSON.stringify(definitions)}, 0)`)
  const second = render.run(`miopiikApplyLinkReferences(${JSON.stringify(first)}, ${JSON.stringify(definitions)}, 0)`)
  assert.equal(first, '[A  B]: https://one.example/x\n\n[x][a b]')
  assert.equal(second, first, '重复追加必须幂等（段内已有定义不再前置）')
})

test('引用定义有效性：trailing junk / 段落续行/缩进代码不收集；同名定义首次胜出', () => {
  const fake = createFakeDsh('mio57-refs-validity', { version: '0.2.3-alpha.4', format: 'minified' })
  const fork = join(tmpRoot, 'fork-mio57-refs-validity')
  cleanDir(fork)
  buildJson([], { dshDir: fake.dshDir, fork, patch: join(tmpRoot, 'patch-mio57-refs-validity.patch') })
  const render = createRenderer(fork, segmentRegistry())
  const refsOf = (text) => render.run(`miopiikLinkReferences(${JSON.stringify(splitTrustedBlocks(text))})`)

  // 1) destination 后有非 title 的尾随 token：不是合法定义，不能收集/前置
  const trailingJunk = '前文 [甲][foo]\n\n```iui\n<ui fallback="f"></ui>\n```\n\n[foo]: https://example.com junk'
  assert.equal(JSON.stringify(refsOf(trailingJunk)), '[]', 'trailing junk 不是 link reference definition')
  const junkNodes = render(trailingJunk, false)[0].props.children
  assert.equal(junkNodes[0].props.text, '前文 [甲][foo]\n\n', '无效定义不得被前置到卡片另一侧')
  assert.equal(junkNodes[2].props.text, '\n\n[foo]: https://example.com junk', '无效定义原样留在原段')

  // 2) 紧接段落行（前面没有空行）：不能打断段落，不是定义
  const paragraphContinuation = 'A paragraph\n[foo]: https://example.com\n\n```iui\n<ui fallback="f"></ui>\n```'
  assert.equal(JSON.stringify(refsOf(paragraphContinuation)), '[]', '段落续行不是 link reference definition')

  // 3) 4 空格缩进是缩进代码，不是定义
  const indentedCode = '    [foo]: https://example.com\n\n```iui\n<ui fallback="f"></ui>\n```'
  assert.equal(JSON.stringify(refsOf(indentedCode)), '[]', '缩进代码里的定义不得收集')

  // 4) 空列表项之后是块起点（与 CommonMark 对齐）
  assert.equal(
    JSON.stringify(refsOf('-\n[foo]: https://example.com')),
    '[{"label":"foo","source":"[foo]: https://example.com","segmentIndex":0}]',
    '空列表项之后允许定义',
  )

  // 4) 同名定义跨两段：整条消息首次出现胜出，后段不得覆盖
  const duplicate = '[a]: https://first.example/a\n\n前文 [甲][a]\n\n```iui\n<ui fallback="f"></ui>\n```\n\n后文 [乙][a]\n\n[a]: https://second.example/a'
  const duplicateNodes = render(duplicate, false)[0].props.children
  assert.equal(duplicateNodes[0].props.text, '[a]: https://first.example/a\n\n前文 [甲][a]\n\n', '本段自己的首个定义保持原样')
  assert.ok(
    duplicateNodes[2].props.text.startsWith('[a]: https://first.example/a\n') && duplicateNodes[2].props.text.includes('后文 [乙][a]'),
    `后段必须前置更早的有效定义（首个 URL）：${duplicateNodes[2].props.text}`,
  )
  assert.ok(duplicateNodes[2].props.text.includes('[a]: https://second.example/a'), '后段同名定义保留在原文里（原生忽略它）')
  const definitions = refsOf(duplicate)
  assert.equal(definitions.length, 1)
  assert.equal(definitions[0].source, '[a]: https://first.example/a')
  const reapplied = render.run(`miopiikApplyLinkReferences(${JSON.stringify(duplicateNodes[2].props.text)}, ${JSON.stringify(definitions)}, 2)`)
  assert.equal(reapplied, duplicateNodes[2].props.text, '前置必须幂等')

  // 5) 正向：完全合法定义（尖括号 destination + 续行 title）正常前置，两侧都能解析
  const legal = '前文 [甲][foo]\n\n```iui\n<ui fallback="f"></ui>\n```\n\n后文 [乙][foo]\n\n[foo]: <https://e.com/a b>\n  "标题"'
  const legalDefinitions = render.run(`miopiikLinkDefinitions(${JSON.stringify(legal)})`)
  assert.equal(legalDefinitions.length, 1)
  assert.equal(legalDefinitions[0].source, '[foo]: <https://e.com/a b>\n"标题"')
  const legalNodes = render(legal, false)[0].props.children
  assert.ok(legalNodes[0].props.text.startsWith('[foo]: <https://e.com/a b>\n"标题"\n\n前文 [甲][foo]'), legalNodes[0].props.text)
  assert.equal(legalNodes[2].props.text, '\n\n后文 [乙][foo]\n\n[foo]: <https://e.com/a b>\n  "标题"')
})

test('无卡片单段路径：原生直通 props 完全一致（含 textInteractionSource），key 不变', () => {
  const fake = createFakeDsh('mio57-native', { version: '0.2.2-rc.1', format: 'pretty' })
  const fork = join(tmpRoot, 'fork-mio57-native')
  cleanDir(fork)
  buildJson([], { dshDir: fake.dshDir, fork, patch: join(tmpRoot, 'patch-mio57-native.patch') })
  const render = createRenderer(fork, segmentRegistry())

  const text = '正文 [x][r]\n\n[r]: https://example.com/r'
  for (const streaming of [false, true]) {
    const rendered = render(text, streaming)
    assert.equal(rendered.length, 1, '无卡片时只渲染一个原生 MarkdownText')
    const node = rendered[0]
    assert.equal(node.type, 'markdown')
    assert.equal(node.key, 0)
    assert.equal(
      JSON.stringify(node.props),
      JSON.stringify({ text, streaming, labels: {}, fileMentions: [], pathImages: {}, textInteractionSource: true }),
      '无卡片单段路径必须与原生直通 props 完全一致（字段、顺序、值都不变）',
    )
  }
})

test('行内嫁接与局部降级路径保留（能力标记/本地开关/HTML 块不受 MIO-57 改造影响）', () => {
  const fake = createFakeDsh('mio57-legacy', { version: '0.2.2-rc.1', format: 'pretty' })
  const fork = join(tmpRoot, 'fork-mio57-legacy')
  cleanDir(fork)
  buildJson([], { dshDir: fake.dshDir, fork, patch: join(tmpRoot, 'patch-mio57-legacy.patch') })
  const grafted = []
  const render = createRenderer(fork, segmentRegistry({ segments: splitTrustedMarkdown, graftInline: (node) => grafted.push(node) }), {
    useRef: () => ({ current: { id: 'root' } }),
    useLayoutEffect: (effect) => effect(),
  })
  // 定稿态行内 token：仍走 MiopiikGraftText（原生先渲染，再 DOM 嫁接）
  const settled = render('状态 {{badge:success:完成}}', false)
  assert.equal(settled[0].type.name, 'MiopiikGraftText')
  const inner = settled[0].type(settled[0].props)
  assert.equal(inner.props.children.type, 'markdown')
  assert.deepEqual(grafted, [{ id: 'root' }])
  // 流式态不嫁接
  const streaming = render('状态 {{badge:success:完成', true) // eslint-disable-line
  assert.equal(streaming[0].type, 'markdown')

  // 本地开关关闭（localStorage 'miopiik.markdownEmbeds' === '0'）时回原生直通
  const client = readFileSync(join(fork, 'lib', 'client.js'), 'utf8')
  assert.match(client, /miopiik\.markdownEmbeds"\) === "0"\) return false/u)
  assert.match(client, /globalThis\.__miopiikMarkdownEmbedsHost = true/u)
})

// ---------------------------------------------------------------------------
// 真实官方包集成（.dsh/tmp 存在时执行，干净 clone 跳过）
// ---------------------------------------------------------------------------

const OFFICIAL = [
  { label: 'rc.5', version: '0.2.2-rc.5', expectedPrimitives: '_deepseek_ai_dsh_client_ui_primitives' },
  { label: 'alpha.4', version: '0.2.3-alpha.4', expectedPrimitives: '_deepseek_ai_dsh_client_ui_primitives_client' },
  { label: 'rc0301', version: '0.3.0-rc.1', expectedPrimitives: '_deepseek_ai_dsh_client_ui_primitives_client' },
]

for (const official of OFFICIAL) {
  const packageDir = join(root, '.dsh', 'tmp', 'pkgs', official.label.replace('.', ''), 'package')
  const skip = existsSync(join(packageDir, 'lib', 'client.js')) ? false : '无官方包（干净 clone 不依赖网络/临时包）'

  test(`官方 ${official.label} 集成：重建、--check、MIO-57 结构与 reasoning 字节`, { skip }, () => {
    const upstreamSource = readFileSync(join(packageDir, 'lib', 'client.js'), 'utf8')
    const install = createOfficialInstall(official.label.replace('.', '_'), packageDir)
    const fork = join(tmpRoot, `official-fork-${official.label}`)
    const patch = join(tmpRoot, `official-${official.label}.patch`)
    cleanDir(fork)
    rmSync(patch, { force: true })
    const json = buildJson([], { upstreamDir: install.packageDir, fork, patch })
    assert.equal(json.version, official.version)
    assert.equal(json.format, 'minified')
    assert.equal(json.aliases.primitives, official.expectedPrimitives)
    assert.equal(json.reasoningUnchanged, true)
    checkNodeCheck(join(fork, 'lib', 'client.js'))

    const patched = readFileSync(join(fork, 'lib', 'client.js'), 'utf8')
    assert.equal(reasoningBytes(patched), reasoningBytes(upstreamSource), 'reasoning 分支必须逐字节一致')
    assert.match(
      patched,
      new RegExp(`\\(0, ${json.aliases.jsx}\\.jsx\\)\\(${official.expectedPrimitives}\\.MarkdownText`, 'u'),
      '注入代码必须使用动态捕获的宿主标识符',
    )

    const check = runCliOk(['--check'], { upstreamDir: install.packageDir, fork, patch })
    assert.match(check.stdout, /分支一致/u)
    assert.match(check.stdout, new RegExp(official.version.replace(/\./gu, '\\.')))

    const patchText = readFileSync(patch, 'utf8')
    assert.match(patchText, new RegExp(`target\\s*:\\s*@deepseek-ai/dsh-client-ui-chat ${official.version.replace(/\./gu, '\\.')}`))
    assert.match(patchText, /anchor|锚点/u)
    if (official.version === PATCH_TARGET_VERSION) assert.equal(json.patch.canonicalTarget, true)

    // 真实官方压缩包上的 MIO-57 行为（动态捕获的别名全部生效）
    const render = createRenderer(fork, segmentRegistry())
    const rendered = render(CARD_TEXT, false)
    const nodes = rendered[0].props.children
    assert.equal(nodes.length, 3)
    assert.equal(nodes[0].props.textInteractionSource, true)
    assert.equal(nodes[2].props.textInteractionSource, true)
    assert.ok(nodes[0].props.text.startsWith('[a]: https://example.com/a'))
    assert.equal(nodes[2].props.text, '\n\n后文 [乙][b]\n\n[a]: https://example.com/a\n[b]: https://example.com/b')
  })
}

// ---------------------------------------------------------------------------
// 本机真实 DSH（rc.1）回归：保持既有基线行为
// ---------------------------------------------------------------------------

function hostAvailable() {
  try {
    return isDshInstalled() && resolveUpstreamDir() !== ''
  } catch {
    return false
  }
}

const hostSkip = hostAvailable() ? false : '需要真实 DSH 安装（可用 MIOPIIK_DSH_DIR 指定）；无宿主时跳过本机 rc.1 回归'

test('本机 rc.1 回归：--check 一致、fork 能力标记齐全、textInteractionSource 多段生效', { skip: hostSkip }, () => {
  const fork = join(tmpRoot, 'fork-host-rc1')
  const patch = join(tmpRoot, 'patch-host-rc1.patch')
  cleanDir(fork)
  rmSync(patch, { force: true })
  const json = buildJson([], { fork, patch })
  assert.equal(json.version, '0.2.2-rc.1')
  assert.equal(json.format, 'pretty')
  const check = runCliOk(['--check'], { fork, patch })
  assert.match(check.stdout, /分支一致/u)

  const client = readFileSync(join(fork, 'lib', 'client.js'), 'utf8')
  assert.match(client, /__miopiikMarkdownEmbeds/u)
  assert.match(client, /data-miopiik-embed-fallback/u)
  assert.match(client, /MiopiikGraftText/u)
  assert.match(client, /includeOpenIui/u)
  assert.match(client, /renderHtmlBlock/u)
  assert.match(client, /function ReasoningRow/u)
  assert.match(client, /case "reasoning":/u)

  const render = createRenderer(fork, segmentRegistry())
  const nodes = render(CARD_TEXT, false)[0].props.children
  assert.equal(nodes[0].props.textInteractionSource, true)
  assert.equal(nodes[2].props.textInteractionSource, true)
  assert.ok(nodes[0].props.text.startsWith('[a]: https://example.com/a'))
})
