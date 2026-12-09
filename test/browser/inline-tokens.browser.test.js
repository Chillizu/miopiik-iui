import test from 'node:test'
import assert from 'node:assert/strict'

import { SETUP, dumpDom, findChromium } from './harness.js'
import { build } from '../../tools/build.mjs'
import { describeInlineToken, scanInlineTokens } from '../../shared/inline-tokens.js'

/**
 * 真实 Chromium 里的行内 token 三条路径对照。
 *
 * - AST：`segments()` 切出的行内节点；
 * - JSX：`renderInline()` 挂载后的 React 元素；
 * - DOM：`graftInline()` 在原生文本节点上原位替换的宿主管线。
 *
 * 断言最终可见文字、data 属性、aria 与行内样式；JSX 与 DOM 的样式必须逐项一致。
 * bundle 由 tools/build.mjs 的 build() 现场生成，因此不依赖仓库里可能过期的 client.js。
 */
const SAMPLE = '构建 {{badge:success:通过}}，耗时 {{badge:neutral:42s}}；状态 {{icon:check}}。\n本地验证命令：{{code:npm test}}'
const EDGE = '未知 {{unknown:x}} 保持字面；未知图标 {{icon:nope}} 用默认点；无 tone {{badge:草稿}}；历史 tone {{badge:info:待定}}。'

/** 用同一份映射把 token 替换成可见文字，作为最终文字的期望值。 */
function visibleText(markdown) {
  let cursor = 0
  let output = ''
  for (const match of scanInlineTokens(markdown)) {
    output += markdown.slice(cursor, match.start)
    output += describeInlineToken(match.kind, match.payload).text
    cursor = match.end
  }
  return output + markdown.slice(cursor)
}

const SAMPLE_SPECS = scanInlineTokens(SAMPLE).map((match) => describeInlineToken(match.kind, match.payload))
const EDGE_SPECS = scanInlineTokens(EDGE).map((match) => describeInlineToken(match.kind, match.payload))

function page(run) {
  return '<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body><main id="root" style="width:650px;max-width:100%"></main><script>'
    + SETUP + '\n' + build() + '\n' + run + '</script></body></html>'
}

const RUN = `
    const inlineFailures = [];
    const flag = (name) => { document.body.dataset[name] = 'ok' };
    const fail = (name, detail) => { document.body.dataset[name] = 'failed:' + detail; inlineFailures.push(name + ':' + detail) };
    const slots = [];
    const module = plugin.factory((name) => {
      if (name === 'react') return React;
      if (name === '@deepseek-ai/dsh-client-ui-primitives') return primitives;
      throw new Error('unexpected module ' + name);
    });
    module.apply({ effect() {}, slots: {
      inject(name, callback) { if (name !== 'plugins.bundle.config') throw new Error('wrong slot ' + name); callback(); },
      register() {},
    } });
    const embeds = globalThis.__miopiikMarkdownEmbeds;
    const SAMPLE = ${JSON.stringify(SAMPLE)};
    const EDGE = ${JSON.stringify(EDGE)};
    const SAMPLE_SPECS = ${JSON.stringify(SAMPLE_SPECS)};
    const EDGE_SPECS = ${JSON.stringify(EDGE_SPECS)};
    const EXPECTED_TEXT = ${JSON.stringify(visibleText(SAMPLE))};
    const EXPECTED_EDGE_TEXT = ${JSON.stringify(visibleText(EDGE))};

    const mountHost = (markdown) => {
      const host = document.createElement('div');
      document.getElementById('root').appendChild(host);
      const parts = embeds.segments(markdown);
      const children = parts.map((part) => part.kind === 'inline' ? embeds.renderInline(part.node) : part.text);
      mountElement(React.createElement('div', null, ...children), host);
      return host;
    };
    const graftHost = (markdown) => {
      const host = document.createElement('div');
      document.getElementById('root').appendChild(host);
      host.textContent = markdown;
      host.dataset.grafted = String(embeds.graftInline(host));
      return host;
    };
    const collect = (host) => [...host.querySelectorAll('[data-iui-badge],[data-iui-icon],code')].map((el) => ({
      tag: el.tagName.toLowerCase(),
      text: el.textContent,
      badge: el.getAttribute('data-iui-badge'),
      icon: el.getAttribute('data-iui-icon'),
      role: el.getAttribute('role'),
      aria: el.getAttribute('aria-label'),
      style: el.style.cssText,
      grafter: el.getAttribute('data-miopiik-graft'),
    }));
    const checkList = (name, jsx, graft, specs) => {
      if (jsx.length !== specs.length) return fail(name, 'JSX 元素数 ' + jsx.length + ' != ' + specs.length);
      if (graft.length !== specs.length) return fail(name, 'DOM 元素数 ' + graft.length + ' != ' + specs.length);
      for (let index = 0; index < specs.length; index += 1) {
        const expected = specs[index];
        const a = jsx[index];
        const b = graft[index];
        if (a.text !== expected.text) return fail(name, 'JSX 文字 ' + JSON.stringify(a.text) + ' != ' + JSON.stringify(expected.text));
        if (b.text !== expected.text) return fail(name, 'DOM 文字 ' + JSON.stringify(b.text) + ' != ' + JSON.stringify(expected.text));
        for (const [attr, value] of Object.entries(expected.attrs)) {
          const key = attr === 'data-iui-badge' ? 'badge' : attr === 'data-iui-icon' ? 'icon' : attr === 'aria-label' ? 'aria' : attr;
          if (a[key] !== String(value)) return fail(name, 'JSX ' + attr + '=' + a[key] + ' != ' + value);
          if (b[key] !== String(value)) return fail(name, 'DOM ' + attr + '=' + b[key] + ' != ' + value);
        }
        if (a.style !== b.style) return fail(name, '样式不一致：JSX[' + a.style + '] DOM[' + b.style + ']');
      }
      return true;
    };

    try {
      const jsxSample = mountHost(SAMPLE);
      const graftSample = graftHost(SAMPLE);
      checkList('inlineParity', collect(jsxSample), collect(graftSample), SAMPLE_SPECS);
      if (jsxSample.textContent !== EXPECTED_TEXT) fail('inlineText', 'JSX 最终文字不符: ' + JSON.stringify(jsxSample.textContent));
      if (graftSample.textContent !== EXPECTED_TEXT) fail('inlineText', 'DOM 最终文字不符: ' + JSON.stringify(graftSample.textContent));
      if (graftSample.dataset.grafted !== String(SAMPLE_SPECS.length)) fail('inlineText', 'graft 次数 ' + graftSample.dataset.grafted);
      flag('inlineText');

      const jsxEdge = mountHost(EDGE);
      const graftEdge = graftHost(EDGE);
      checkList('inlineEdge', collect(jsxEdge), collect(graftEdge), EDGE_SPECS);
      if (!jsxEdge.textContent.includes('{{unknown:x}}') || !graftEdge.textContent.includes('{{unknown:x}}')) fail('inlineEdge', '未知 token 应保持字面');
      if (jsxEdge.textContent !== EXPECTED_EDGE_TEXT || graftEdge.textContent !== EXPECTED_EDGE_TEXT) fail('inlineEdge', '边界样例最终文字不符');
      flag('inlineEdge');
    } catch (error) {
      fail('inlineFatal', String(error && error.stack || error));
    }
    document.body.dataset.inlineErrors = inlineFailures.join('|');
    if (inlineFailures.length === 0) flag('inlineParityOk');
  `

test('真实 Chromium：行内 token 的 AST/JSX/DOM 三条路径文字、aria 与样式一致', (t) => {
  const chromium = findChromium()
  if (chromium === null) {
    t.skip('未找到 Chromium（可用 CHROMIUM_PATH / MIOPIIK_CHROMIUM 指定）：跳过行内 token 渲染对照')
    return
  }
  let html
  try {
    html = dumpDom(page(RUN), 'inline-tokens', { width: 900 })
  } catch (error) {
    t.skip(`Chromium 不可用（${error.code ?? error.message}）：跳过行内 token 渲染对照`)
    return
  }
  assert.match(html, /data-inline-errors=""/u, '页面不应有运行时错误')
  assert.match(html, /data-inline-text="ok"/u, 'JSX/DOM 的最终文字与 graft 次数应符合映射')
  assert.match(html, /data-inline-parity-ok="ok"/u, 'JSX 与 DOM 的文字、aria、样式应逐项一致')
  assert.match(html, /data-inline-edge="ok"/u, '未知 token/未知图标/历史 tone 的惰性边界应保持')
  // 最终可见文字也必须在转储 DOM 里出现（证据不是只写在 dataset 上）。
  assert.match(html, /构建 <span[^>]*data-iui-badge="success"[^>]*>通过<\/span>，耗时 <span[^>]*data-iui-badge="neutral"[^>]*>42s<\/span>；状态 <span[^>]*data-iui-icon="check"[^>]*role="img"[^>]*aria-label="check"[^>]*>✓<\/span>。/u)
  assert.match(html, /本地验证命令：<code[^>]*>npm test<\/code>/u)
  assert.match(html, /\{\{unknown:x\}\}/u, '未知 token 在两条路径都应保留字面文字')
  assert.match(html, /data-iui-icon="nope"[^>]*role="img"[^>]*aria-label="nope"[^>]*>•<\/span>/u, '未知图标应回落为点字形并保留名字')
  assert.doesNotMatch(html, /data-iui-badge="info"/u, '历史 token 语法不接受 info tone')
})
