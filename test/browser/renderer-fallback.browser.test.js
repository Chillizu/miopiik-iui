/**
 * MIO-59 统一降级视图：不可解析 / 不可映射内容仍然可读。
 *
 * 真实 headless Chromium（test/browser/harness.js）里挂载生成的 client bundle，断言：
 *  - 可信的纯文本摘要留在 [data-iui-output="invalid"] 内的 role="status" 元素；
 *  - 原始围栏文本在默认收起的 <details data-iui-raw="1"> 里，**首次展开才挂载**，
 *    展开后呈现完整原文（不截断），只读、可选、可一键复制，不执行、不二次解析；
 *  - 旧 spec 的 fallback 字段不进入读者视图，只出现在原文披露中；
 *  - 流式阶段不出现原文披露；正常内容完全不受影响。
 *
 * 环境没有 Chromium 时整体 skip，而不是伪造断言。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { dumpDom, findChromium, renderPage } from './harness.js'

const chromium = findChromium()
const skip = chromium === null ? 'chromium not found' : false

const BAD_ML = '<ui fallback="这张图展示流程关系"></ui>'
const BAD_JSON = '{"fallback":"未写完的声明"'
const BAD_ROOT = '{"fallback":"替代结论","root":{"type":"unknown-root"}}'
const LEGACY_UNMAPPABLE = '{"widget":"mermaid","fallback":"OLD-FALLBACK-SECRET","props":{}}'
const LEGACY_MAPPABLE = '{"widget":"dataset","fallback":"旧数据集兜底","props":{"columns":["项目","数值"],"rows":[["甲",1],["乙",2]]}}'
const VALID_CARD = '<ui title="正常卡片"><text>正常内容在这里</text></ui>'
const STREAM_FALLBACK = '<ui fallback="流式兜底文本"></ui>'
const STREAM_INVALID_JSON = '{"widget":'
const WEIRD_TAIL = 'WEIRD-TAIL-ZZZ'
const LAZY_TAIL = 'LAZY-TAIL-MARKER-ZZZ'
const WEIRD_SOURCE = '{"fallback":"极端内容","payload":"' + '😀😀'.repeat(3000) + '\u202e\u0000\u0301"' + WEIRD_TAIL + '"}'
// 未配对的 UTF-16 代理项无法被 Chromium 序列化（文本节点会让 dump 直接崩）：
// 渲染器必须替换成 U+FFFD 而不是把浏览器带走。
const LONE_SOURCE = '{"fallback":"孤立代理项","payload":"ab\uD800cd\uDC00ef"}'
// 渲染器只把「未配对的代理项」换成 U+FFFD（成对代理项是正常 emoji）。
const LONE_EXPECTED = LONE_SOURCE.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/gu, '\uFFFD').replace(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/gu, '\uFFFD')
const LAZY_SOURCE = '{"fallback":"懒挂载","payload":"' + 'x'.repeat(5000) + LAZY_TAIL + '"}'
// 受信摘要里也可能混入未配对代理项：渲染器同样在进入 DOM 前换成 U+FFFD。
const SUMMARY_LONE = '{"fallback":"摘要\uD800文字","root":{"type":"unknown-root"}}'

const RUN = `
    ;(async () => { // 行首分号：避免与 bundle 末尾的调用表达式连成一次调用

    try {
    const slots = [];
    const module = plugin.factory(name => {
      if (name === 'react') return React;
      if (name === '@deepseek-ai/dsh-client-ui-primitives') return primitives;
      throw Error('unexpected module ' + name);
    });
    module.apply({
      effect() {},
      slots: {
        inject(name, callback) { if (name !== 'plugins.bundle.config') throw Error('wrong slot ' + name); callback() },
        register(meta, render) { slots.push({ meta, render }) },
      },
    });
    const embeds = globalThis.__miopiikMarkdownEmbeds;
    const rootHost = document.getElementById('root');
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const mount = (raw, options) => {
      const host = document.createElement('div');
      rootHost.appendChild(host);
      const live = options !== undefined && options.live === true;
      mountElement(live ? embeds.renderBlockStreaming(raw) : embeds.renderBlock(raw), host);
      return host;
    };
    const copyStub = { writeText(value) { window.__rawCopied = value; return Promise.resolve() } };
    const setClipboard = (value) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value });
    setClipboard(copyStub);
    const detailsOf = (host) => host.querySelector('[data-iui-raw="1"]');
    const preOf = (host) => {
      const details = detailsOf(host);
      return details === null ? null : details.querySelector('pre');
    };
    const inspect = (host) => {
      const root = host.querySelector('[data-iui-output="invalid"]');
      const summaryEl = root === null ? null : (root.getAttribute('data-iui-summary') === '1' ? root : root.querySelector('[data-iui-summary="1"]'));
      const details = root === null ? null : detailsOf(root);
      const pre = details === null ? null : details.querySelector('pre');
      let diagnostics = [];
      if (root !== null) { try { diagnostics = JSON.parse(root.getAttribute('data-iui-diagnostics') ?? '[]') } catch { diagnostics = ['BAD-JSON'] } }
      return {
        invalid: root !== null,
        format: root === null ? null : root.getAttribute('data-iui-format'),
        diagnostics,
        summaryText: summaryEl === null ? null : summaryEl.textContent,
        summaryRole: summaryEl === null ? null : summaryEl.getAttribute('role'),
        summaryInsideRoot: summaryEl !== null && root !== null && root.contains(summaryEl),
        hasDetails: details !== null,
        detailsOpen: details === null ? null : details.open,
        detailsTag: details === null ? null : details.tagName,
        summaryLabel: details === null ? null : (details.querySelector('summary') === null ? null : details.querySelector('summary').textContent),
        hasPre: pre !== null,
        preText: pre === null ? null : pre.textContent,
        textLength: host.textContent.length,
        hasScript: host.querySelector('script') !== null,
      };
    };
    // 首次展开：details.open = true + 触发 toggle；等待 React 重渲染后重新查询节点。
    const expand = async (host) => {
      const before = inspect(host);
      const details = detailsOf(host);
      if (details === null) return { before, after: inspect(host) };
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
      await wait(60);
      const fresh = detailsOf(host);
      const pre = preOf(host);
      let selectionText = null;
      if (pre !== null && typeof window.getSelection === 'function') {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(pre);
        selection.removeAllRanges();
        selection.addRange(range);
        selectionText = String(selection);
        selection.removeAllRanges();
      }
      const copyButton = fresh === null ? null : fresh.querySelector('[data-iui-raw-copy="1"]');
      const hint = fresh === null ? null : fresh.querySelector('[data-iui-raw-hint="1"]');
      return {
        before,
        after: {
          ...inspect(host),
          open: fresh === null ? null : (fresh.open === true || fresh.hasAttribute('open')),
          fullEqualsSource: pre !== null && pre.textContent === (host.__expectedSource ?? null),
          preElementChildren: pre === null ? null : pre.children.length,
          preChildTextNodes: pre === null ? null : [...pre.childNodes].filter((child) => child.nodeType === 3).length,
          hintText: hint === null ? null : hint.textContent,
          copyLabel: copyButton === null ? null : copyButton.textContent,
          selectionText,
        },
      };
    };
    const report = {};

    // (a) 无法解析的 ML：可信 fallback 摘要 + 首次展开才挂载的完整原文
    const badMlHost = mount(${JSON.stringify(BAD_ML)});
    badMlHost.__expectedSource = ${JSON.stringify(BAD_ML)};
    report.badMl = await expand(badMlHost);
    report.badMl.after.fullEqualsSource = badMlHost.querySelector('pre') !== null && badMlHost.querySelector('pre').textContent === ${JSON.stringify(BAD_ML)};
    report.badMl.after.selectionEqualsSource = report.badMl.after.selectionText === ${JSON.stringify(BAD_ML)};

    // (b) 非法 JSON：中性提示 + 收起原文（展开后完整）
    const badJsonHost = mount(${JSON.stringify(BAD_JSON)});
    report.badJson = await expand(badJsonHost);
    report.badJson.after.fullEqualsSource = preOf(badJsonHost) !== null && preOf(badJsonHost).textContent === ${JSON.stringify(BAD_JSON)};

    // (c) 校验失败（未知根类型）：作者 fallback 摘要 + 收起原文（展开后完整）
    const badRootHost = mount(${JSON.stringify(BAD_ROOT)});
    report.badRoot = await expand(badRootHost);
    report.badRoot.after.fullEqualsSource = preOf(badRootHost) !== null && preOf(badRootHost).textContent === ${JSON.stringify(BAD_ROOT)};

    // (d) 旧版无法映射：固定中性提示，旧 fallback 字段只在完整原文里
    const legacyHost = mount(${JSON.stringify(LEGACY_UNMAPPABLE)});
    report.legacyUnmappable = await expand(legacyHost);
    report.legacyUnmappable.after.fullEqualsSource = preOf(legacyHost) !== null && preOf(legacyHost).textContent === ${JSON.stringify(LEGACY_UNMAPPABLE)};
    report.legacyUnmappable.summaryHasSecret = (report.legacyUnmappable.before.summaryText ?? '').includes('OLD-FALLBACK-SECRET');
    report.legacyUnmappable.rawHasSecret = (report.legacyUnmappable.after.preText ?? '').includes('OLD-FALLBACK-SECRET');

    // (e) 旧版可映射：正常渲染，不进入降级视图
    const mappedHost = mount(${JSON.stringify(LEGACY_MAPPABLE)});
    report.legacyMappable = {
      ok: mappedHost.querySelector('[data-iui-output="ok"]') !== null,
      text: mappedHost.textContent,
      hasRaw: mappedHost.querySelector('[data-iui-raw="1"]') !== null,
      invalid: mappedHost.querySelector('[data-iui-output="invalid"]') !== null,
    };

    // (f) 普通有效卡片：正常渲染，且没有原文披露
    const validHost = mount(${JSON.stringify(VALID_CARD)});
    report.validCard = {
      ok: validHost.querySelector('[data-iui-output="ok"]') !== null,
      text: validHost.textContent,
      hasRaw: validHost.querySelector('[data-iui-raw="1"]') !== null,
    };

    // (g) 流式：有可信摘要时只显示摘要，不出现原文披露
    report.streamFallback = inspect(mount(${JSON.stringify(STREAM_FALLBACK)}, { live: true }));
    const streamHiddenHost = mount(${JSON.stringify(STREAM_INVALID_JSON)}, { live: true });
    const streamHiddenRoot = streamHiddenHost.querySelector('[data-iui-output="invalid"]');
    report.streamHidden = {
      invalid: streamHiddenRoot !== null,
      hidden: streamHiddenRoot === null ? null : streamHiddenRoot.hidden === true,
      streaming: streamHiddenRoot === null ? null : streamHiddenRoot.getAttribute('data-iui-streaming'),
      hasDetails: streamHiddenHost.querySelector('[data-iui-raw="1"]') !== null,
      text: streamHiddenHost.textContent,
    };

    // (h) 复制原文：clipboard 可用时写入完整原文并给出状态
    window.__rawCopied = null;
    const copyDetails = detailsOf(badMlHost);
    const copyButton = copyDetails === null ? null : copyDetails.querySelector('[data-iui-raw-copy="1"]');
    if (copyButton !== null) copyButton.click();
    await wait(60);
    const copyDetailsAfter = detailsOf(badMlHost);
    const copyStatus = copyDetailsAfter === null ? null : copyDetailsAfter.querySelector('[data-iui-raw-copy-status]');
    report.copyOk = {
      buttonFound: copyButton !== null,
      copiedEqualsSource: window.__rawCopied === ${JSON.stringify(BAD_ML)},
      status: copyStatus === null ? null : copyStatus.getAttribute('data-iui-raw-copy-status'),
      text: copyStatus === null ? null : copyStatus.textContent,
    };

    // (i) 复制不可用：明确降级提示，原文仍可手动选择
    const unsupportedHost = mount(${JSON.stringify(BAD_JSON)});
    const unsupportedExpanded = await expand(unsupportedHost);
    setClipboard(undefined);
    const unsupportedDetails = detailsOf(unsupportedHost);
    const unsupportedButton = unsupportedDetails === null ? null : unsupportedDetails.querySelector('[data-iui-raw-copy="1"]');
    if (unsupportedButton !== null) unsupportedButton.click();
    await wait(60);
    const unsupportedFresh = detailsOf(unsupportedHost);
    const unsupportedStatus = unsupportedFresh === null ? null : unsupportedFresh.querySelector('[data-iui-raw-copy-status]');
    report.copyUnsupported = {
      status: unsupportedStatus === null ? null : unsupportedStatus.getAttribute('data-iui-raw-copy-status'),
      text: unsupportedStatus === null ? null : unsupportedStatus.textContent,
      hasPre: unsupportedExpanded.after.hasPre,
    };
    setClipboard(copyStub);

    // (j) 懒挂载：超过 4000 字符的完整原文，未展开时不得进入 DOM（只看挂载点内部）
    const lazyHost = mount(${JSON.stringify(LAZY_SOURCE)});
    const lazyDetails = detailsOf(lazyHost);
    report.lazy = {
      ...inspect(lazyHost),
      sourceLength: ${JSON.stringify(LAZY_SOURCE)}.length,
      hasTail: lazyHost.textContent.includes(${JSON.stringify(LAZY_TAIL)}),
      rawOuterHtml: lazyDetails === null ? null : lazyDetails.outerHTML,
      rawTextContent: lazyDetails === null ? null : lazyDetails.textContent,
      rawHasPre: lazyDetails !== null && lazyDetails.querySelector('pre') !== null,
      rawHasTail: lazyDetails !== null && lazyDetails.textContent.includes(${JSON.stringify(LAZY_TAIL)}),
    };

    // (k) 超长/异常 Unicode 原文：展开后完整、含尾部标记、不崩溃
    const weirdHost = mount(${JSON.stringify(WEIRD_SOURCE)});
    report.weird = await expand(weirdHost);
    report.weird.sourceLength = ${JSON.stringify(WEIRD_SOURCE)}.length;
    const weirdPre = preOf(weirdHost);
    report.weird.after.fullEqualsSource = weirdPre !== null && weirdPre.textContent === ${JSON.stringify(WEIRD_SOURCE)};
    report.weird.after.tailPresent = weirdPre !== null && weirdPre.textContent.includes(${JSON.stringify(WEIRD_TAIL)});
    report.weird.after.tailAt = weirdPre === null ? null : weirdPre.textContent.indexOf(${JSON.stringify(WEIRD_TAIL)});

    // (l) 孤立代理项：替换成 U+FFFD，浏览器不崩溃、仍可展开阅读
    const loneHost = mount(${JSON.stringify(LONE_SOURCE)});
    report.lone = await expand(loneHost);
    const lonePre = preOf(loneHost);
    const loneExpected = ${JSON.stringify(LONE_EXPECTED)};
    report.lone.after.sanitizedEquals = lonePre !== null && lonePre.textContent === loneExpected;
    report.lone.after.hasReplacementChar = lonePre !== null && lonePre.textContent.includes('\uFFFD');
    report.lone.after.preText = lonePre === null ? null : lonePre.textContent;
    report.lone.after.expected = loneExpected;

    // (m) 受信摘要含未配对代理项：摘要文本在进入 DOM 前即被净化，且原文未展开不挂载
    const summaryLoneHost = mount(${JSON.stringify(SUMMARY_LONE)});
    report.summaryLone = inspect(summaryLoneHost);

    document.body.dataset.fallbackReport = JSON.stringify(report);
    document.body.dataset.fallbackErrors = failures.join('|');
    } catch (error) {
      document.body.dataset.fallbackScriptError = String((error && error.stack) || error);
      document.body.dataset.fallbackErrors = failures.join('|');
    }
    })();
`

/** 读取 body 上的 data-* 属性（dump-dom 输出会给属性值做实体转义）。 */
function decodeEntities(value) {
  return String(value)
    .replace(/&quot;/gu, '"')
    .replace(/&#39;|&apos;/gu, "'")
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&amp;/gu, '&')
}

function readBodyAttributes(html) {
  const bodyTag = /<body([^>]*)>/u.exec(html)
  const attributes = {}
  if (bodyTag === null) return attributes
  for (const match of bodyTag[1].matchAll(/([A-Za-z0-9-]+)="([^"]*)"/gu)) attributes[match[1]] = decodeEntities(match[2])
  return attributes
}

let measured = null
function measure() {
  if (measured !== null) return measured
  const html = dumpDom(renderPage(RUN), 'renderer-fallback')
  const attributes = readBodyAttributes(html)
  const raw = attributes['data-fallback-report']
  if (typeof raw !== 'string') {
    throw new Error('页面未产出 data-fallback-report: ' + (attributes['data-fallback-script-error'] ?? '（无脚本错误信息）') + ' | errors=' + (attributes['data-fallback-errors'] ?? ''))
  }
  // 注意：dump 的 HTML 也含内联脚本源码（里面有 LAZY/WEIRD 常量），
  // 所以「DOM 里有没有原文」只能以挂载点内部为准，不做整页字符串判断。
  measured = { html, report: JSON.parse(raw), errors: attributes['data-fallback-errors'] ?? '' }
  return measured
}

test('无 JS 异常穿过降级路径', { skip }, () => {
  const { errors } = measure()
  assert.equal(errors, '', '降级路径抛出未捕获异常: ' + errors)
})

test('(a) 无法解析的 ML：可信摘要 + 首次展开才挂载完整原文', { skip }, () => {
  const { report } = measure()
  const badMl = report.badMl
  assert.equal(badMl.before.invalid, true, '应产出 data-iui-output="invalid"')
  assert.equal(badMl.before.format, 'ml')
  assert.equal(badMl.before.summaryText, '这张图展示流程关系', '作者 fallback 摘要应原样呈现')
  assert.equal(badMl.before.summaryRole, 'status', '摘要须是可读的 role="status" 文本')
  assert.equal(badMl.before.summaryInsideRoot, true, '摘要必须在 invalid 根内')
  assert.ok(badMl.before.diagnostics.length > 0, '诊断信息应留在 data-iui-diagnostics')
  assert.equal(badMl.before.hasDetails, true, '应有 <details data-iui-raw="1">')
  assert.equal(badMl.before.detailsTag, 'DETAILS')
  assert.equal(badMl.before.detailsOpen, false, '原文披露默认收起')
  assert.equal(badMl.before.summaryLabel, '查看原始内容')
  assert.equal(badMl.before.hasPre, false, '首次展开前 <pre> 不应挂载（懒挂载）')
  assert.equal(badMl.after.open, true, '展开后 details 应处于打开状态')
  assert.equal(badMl.after.hasPre, true, '展开后应挂载 <pre>')
  assert.equal(badMl.after.fullEqualsSource, true, '<pre> 的 textContent 应等于完整原始围栏文本')
  assert.equal(badMl.after.preChildTextNodes, 1, '原文是单个纯文本节点')
  assert.equal(badMl.after.preElementChildren, 0, '原文不被解析成元素')
  assert.equal(badMl.after.hasScript, false, '原文不得执行脚本')
  assert.equal(badMl.after.selectionEqualsSource, true, '展开后的原文可被选中，且选中内容等于完整原文')
  assert.match(badMl.after.hintText, /完整原始内容/u, '展开后要明确告知这是完整原文')
  assert.match(badMl.after.hintText, new RegExp('共 ' + BAD_ML.length + ' 个字符', 'u'))
  assert.equal(badMl.after.copyLabel, '复制原文')
})

test('(b) 非法 JSON：中性提示 + 收起原文（展开后完整）', { skip }, () => {
  const { report } = measure()
  const badJson = report.badJson
  assert.equal(badJson.before.invalid, true)
  assert.equal(badJson.before.format, 'json')
  assert.equal(badJson.before.summaryText, '这部分内容暂不可用。', '没有可信 fallback 时用中性提示')
  assert.ok(badJson.before.diagnostics.length > 0)
  assert.equal(badJson.before.hasDetails, true)
  assert.equal(badJson.before.detailsOpen, false)
  assert.equal(badJson.before.hasPre, false)
  assert.equal(badJson.after.fullEqualsSource, true, '原始 JSON 文本应完整可选')
})

test('(c) 校验失败（未知根类型）：作者摘要 + 收起原文（展开后完整）', { skip }, () => {
  const { report } = measure()
  const badRoot = report.badRoot
  assert.equal(badRoot.before.invalid, true)
  assert.equal(badRoot.before.summaryText, '替代结论', '整块校验失败仍显示可信 fallback')
  assert.ok(badRoot.before.diagnostics.length > 0)
  assert.equal(badRoot.before.hasDetails, true)
  assert.equal(badRoot.before.detailsOpen, false)
  assert.equal(badRoot.before.hasPre, false)
  assert.equal(badRoot.after.fullEqualsSource, true)
})

test('(d) 旧版不可映射：旧 fallback 字段不进入读者视图，完整原文可展开', { skip }, () => {
  const { report } = measure()
  const legacy = report.legacyUnmappable
  assert.equal(legacy.before.invalid, true)
  assert.equal(legacy.before.format, 'legacy')
  assert.equal(legacy.before.summaryText, '这段旧版内容无法完整显示。', '旧 spec fallback 不得作为读者摘要')
  assert.equal(legacy.summaryHasSecret, false, '可见摘要不能包含 OLD-FALLBACK-SECRET')
  assert.ok(legacy.before.diagnostics.some((line) => /mermaid/u.test(line)), '诊断应说明旧类型无法映射')
  assert.equal(legacy.before.hasDetails, true)
  assert.equal(legacy.before.detailsOpen, false)
  assert.equal(legacy.before.hasPre, false)
  assert.equal(legacy.after.fullEqualsSource, true)
  assert.equal(legacy.rawHasSecret, true, '完整原始 spec 里仍可看到作者写下的 fallback')
})

test('(e) 旧版可映射 spec 仍正常渲染（无回归）', { skip }, () => {
  const { report } = measure()
  const mapped = report.legacyMappable
  assert.equal(mapped.ok, true, '可映射的旧 spec 应渲染为 data-iui-output="ok"')
  assert.equal(mapped.invalid, false, '可映射的旧 spec 不应进入降级视图')
  assert.equal(mapped.hasRaw, false)
  assert.match(mapped.text, /甲/u)
  assert.match(mapped.text, /乙/u)
})

test('(f) 普通有效卡片完全不变（没有原文披露）', { skip }, () => {
  const { report } = measure()
  const card = report.validCard
  assert.equal(card.ok, true)
  assert.equal(card.hasRaw, false, '正常内容不应出现 data-iui-raw')
  assert.match(card.text, /正常内容在这里/u)
})

test('(g) 流式阶段：有摘要只显示摘要，无摘要保持隐藏，均无原文披露', { skip }, () => {
  const { report } = measure()
  const stream = report.streamFallback
  assert.equal(stream.invalid, true)
  assert.equal(stream.summaryText, '流式兜底文本', '流式阶段仍显示可信摘要')
  assert.equal(stream.hasDetails, false, '流式阶段不出现原文披露')
  const hidden = report.streamHidden
  assert.equal(hidden.invalid, true)
  assert.equal(hidden.hidden, true, '无摘要的流式降级应保持隐藏占位')
  assert.equal(hidden.streaming, '1')
  assert.equal(hidden.hasDetails, false)
  assert.equal(hidden.text, '')
})

test('(h) 复制原文：clipboard 可用时写入完整原文，不可用时明确降级', { skip }, () => {
  const { report } = measure()
  const copy = report.copyOk
  assert.equal(copy.buttonFound, true, '展开后应有「复制原文」按钮')
  assert.equal(copy.copiedEqualsSource, true, '复制内容必须是完整原文（不截断）')
  assert.equal(copy.status, 'ok')
  assert.equal(copy.text, '已复制')
  const unsupported = report.copyUnsupported
  assert.equal(unsupported.hasPre, true, '复制不可用时原文仍须可读')
  assert.equal(unsupported.status, 'unsupported', 'clipboard 缺失时应给出不支持状态')
  assert.match(unsupported.text, /不支持自动复制/u, '降级提示应告诉读者手动选择')
})

test('(i) 懒挂载：未展开时完整原文（含 4000 字符之后的尾部标记）不在 DOM', { skip }, () => {
  const { report } = measure()
  const lazy = report.lazy
  assert.equal(lazy.invalid, true)
  assert.equal(lazy.hasDetails, true)
  assert.equal(lazy.detailsOpen, false)
  assert.equal(lazy.hasPre, false, '未展开时不得挂载 <pre>')
  assert.equal(lazy.rawHasPre, false, '折叠节点内部也不得出现 <pre>')
  assert.ok(lazy.sourceLength > 5000, '本轮原文应明显超过 4000 字符')
  assert.equal(lazy.hasTail, false, '未展开时挂载点文本不能含尾部标记')
  assert.equal(lazy.rawHasTail, false, '未展开时折叠节点文本不能含尾部标记')
  assert.equal(lazy.rawTextContent, '查看原始内容', '未展开时折叠节点只有 summary 文本')
  assert.ok(String(lazy.rawOuterHtml).includes('<pre') === false, '折叠节点 outerHTML 里不能有 <pre>')
  assert.ok(lazy.textLength < 1000, '未展开时宿主文本应只有摘要与 summary，实际 ' + lazy.textLength)
})

test('(j) 超长/异常 Unicode：展开后完整原文、含尾部、不崩溃', { skip }, () => {
  const { report } = measure()
  const weird = report.weird
  assert.equal(weird.before.invalid, true, '巨量原文不应让整块渲染崩溃')
  assert.equal(weird.before.hasDetails, true)
  assert.equal(weird.before.detailsOpen, false)
  assert.equal(weird.before.hasPre, false, '展开前不挂载正文')
  assert.ok(weird.sourceLength > 12000)
  assert.equal(weird.after.fullEqualsSource, true, '展开后必须呈现完整原文（含特殊 Unicode）')
  assert.equal(weird.after.tailPresent, true, '4000 字符之后的尾部内容也要出现')
  assert.ok(weird.after.tailAt > 4000, '尾部标记确实在 4000 字符之后: ' + weird.after.tailAt)
  assert.equal(weird.after.preText.includes(WEIRD_TAIL), true, '展开后 <pre> 应包含尾部内容')
  assert.equal(weird.after.hasScript, false)
})

test('(k) 孤立代理项：替换为 U+FFFD，不把 Chromium 带走', { skip }, () => {
  const { report } = measure()
  const lone = report.lone
  assert.equal(lone.before.invalid, true, '含孤立代理项的原文仍应降级展示')
  assert.equal(lone.before.hasDetails, true)
  assert.equal(lone.before.hasPre, false)
  assert.equal(lone.after.sanitizedEquals, true, '完整原文只把不可渲染的代理项换成 U+FFFD，actual=' + JSON.stringify(lone.after.preText) + ' expected=' + JSON.stringify(lone.after.expected))
  assert.equal(lone.after.hasReplacementChar, true)
})

test('(l) 受信摘要含未配对代理项：进 DOM 前净化为 U+FFFD，浏览器不崩溃', { skip }, () => {
  const { report } = measure()
  const summaryLone = report.summaryLone
  assert.equal(summaryLone.invalid, true)
  assert.equal(summaryLone.summaryRole, 'status')
  assert.equal(summaryLone.summaryText, '摘要\uFFFD文字', '摘要里的未配对代理项必须换成 U+FFFD')
  assert.equal(summaryLone.hasPre, false, '原文未展开仍不挂载')
})
