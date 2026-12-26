/**
 * 沙箱文档（```html 围栏）的宿主主题预设。
 *
 * 为什么需要它：iframe 是独立文档，不能继承宿主的 CSS 变量，
 * 模型手写的深色卡片很容易和 DSH 本体风格对不上。这里在渲染时从宿主 DOM 采样
 * 设计令牌（--dsw-alias-* / --dsw-font-* / --dsw-radius-*），解析成绝对色值后
 * 以内联 <style> 注入沙箱文档，于是文档"天生就像宿主的一部分"。
 *
 * 设计约束：
 *   - 只读采样，不写宿主 DOM（探针元素同步创建/移除，position:fixed 隐藏）；
 *   - 宿主没有令牌时回退到内置深色中性色板，测试与独立浏览器里同样可用；
 *   - 预设样式排在最前面，文档自带 <style> 在后 → 同优先级下文档永远能覆盖预设；
 *   - 不引入任何脚本：预设纯 CSS（含 color-mix 派生层级），JS 执行仍为 0。
 */

import { inlineMarkCss } from './inline-marks.js'

/** 预设类名统一 mi- 前缀，语义对齐 IUI 同名组件（card/metric/badge/callout/progress…）。 */
export const FRAME_PRESET_ATTR = 'data-miopiik-frame-preset'

const FALLBACK = {
  scheme: 'dark',
  bg: '#0d1117',
  surface1: '#161b22',
  surface2: '#1f2630',
  text: '#e6edf3',
  muted: '#9aa7b8',
  faint: '#6d7b8c',
  border: 'rgba(230, 237, 243, 0.14)',
  borderStrong: 'rgba(230, 237, 243, 0.26)',
  accent: '#4176e6',
  onAccent: '#ffffff',
  link: '#6cabff',
  success: '#3fb950',
  warn: '#d29922',
  danger: '#f85149',
  business: '#a371f7',
  codeBg: '#141a22',
  font: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  rsm: '8px',
  rmd: '12px',
  rlg: '16px',
}

/** 颜色令牌：宿主变量名按优先级尝试；全部缺失时用 FALLBACK。 */
const COLOR_TOKENS = {
  bg: ['--dsw-alias-bg-base'],
  surface1: ['--dsw-alias-bg-layer-1'],
  surface2: ['--dsw-alias-bg-layer-2'],
  text: ['--dsw-alias-label-primary'],
  muted: ['--dsw-alias-label-secondary'],
  faint: ['--dsw-alias-label-tertiary'],
  border: ['--dsw-alias-border-l1'],
  borderStrong: ['--dsw-alias-border-l2', '--dsw-alias-border-l3'],
  outline: ['--dsh-button-outline-color', '--dsw-alias-border-l3'],
  inputEdge: ['--dsw-alias-border-l4'],
  hover: ['--dsw-alias-interactive-bg-hover'],
  primaryHover: ['--dsw-alias-button-primary-hover'],
  focus: ['--dsw-focus-ring-color', '--dsw-alias-state-business-primary'],
  tag: ['--dsw-alias-bg-module-platform'],
  inlineCode: ['--dsw-alias-markdown-inline-code'],
  accent: ['--dsw-alias-button-primary-fill', '--dsw-alias-brand-primary', '--dsw-static-deepseek-500'],
  onAccent: ['--dsw-alias-label-primary-foreground', '--dsw-alias-label-primary-inverted'],
  link: ['--dsw-alias-link', '--dsw-static-deepseek-500'],
  success: ['--dsw-alias-state-success-primary'],
  warn: ['--dsw-alias-state-warn-primary'],
  danger: ['--dsw-alias-state-error-primary'],
  business: ['--dsw-alias-state-business-primary'],
  codeBg: ['--dsw-alias-markdown-code-block', '--dsw-alias-bg-layer-2'],
}

/** 非颜色令牌：直接取变量原文（不含 var() 才可用）。 */
const PLAIN_TOKENS = {
  font: ['--dsw-font-family'],
  mono: ['--ds-font-family-code', '--dsw-font-mono'],
  size: ['--dsh-content-font-size'],
  hairline: ['--dsh-hairline-width'],
  rsm: ['--dsw-radius-sm'],
  rmd: ['--dsw-radius-md'],
  rlg: ['--dsw-radius-lg'],
}

// DSH publishes the entire font shorthand, including the user's type scale.
// Keep a local equivalent for hosts that expose only the size and family.
const MARKDOWN_FONTS = {
  base: 'var(--mi-size)/calc(var(--mi-size) + 10px) var(--mi-font)',
  h1: '700 calc(var(--mi-size) + 7px)/calc(var(--mi-size) + 16px) var(--mi-font)',
  h2: '700 calc(var(--mi-size) + 5px)/calc(var(--mi-size) + 14px) var(--mi-font)',
  h3: '700 calc(var(--mi-size) + 4px)/calc(var(--mi-size) + 12px) var(--mi-font)',
  h4: '600 var(--mi-type-base)',
  small: '12px/20px var(--mi-font)',
  table: 'var(--mi-secondary)/calc(var(--mi-secondary) + 9px) var(--mi-font)',
  'table-head': '500 var(--mi-type-table)',
}
for (const key of Object.keys(MARKDOWN_FONTS)) PLAIN_TOKENS[key] = ['--dsw-font-markdown-' + key]

function firstVar(styles, names) {
  for (const style of styles) {
    if (style === null || style === undefined) continue
    for (const name of names) {
      const value = String(style.getPropertyValue(name) ?? '').trim()
      if (value !== '') return value
    }
  }
  return ''
}

/**
 * 从宿主文档采样主题。采样失败（无 document / 无 DOM）时整体回退常量，
 * 保证 node 测试与独立浏览器里同样产出可用文档。
 * @param {Document|null|undefined} doc
 */
export function readHostTheme(doc) {
  const theme = { ...FALLBACK }
  if (doc === null || doc === undefined || typeof doc.createElement !== 'function' || doc.documentElement === null) return theme
  const view = doc.defaultView
  if (view === null || view === undefined || typeof view.getComputedStyle !== 'function') return theme
  // 令牌可能定义在 :root，也可能挂在 body/主题容器上（自定义属性会继承）——两处都看。
  const styles = [view.getComputedStyle(doc.documentElement)]
  // DSH 将用户自选字体、深色覆盖写在 body，优先采用离消息最近的配置。
  if (doc.body) styles.unshift(view.getComputedStyle(doc.body))
  if (firstVar(styles, COLOR_TOKENS.bg)) {
    theme.scheme = doc.body?.hasAttribute?.('data-ds-dark-theme') ? 'dark' : 'light'
  }
  const probe = doc.createElement('span')
  probe.setAttribute('aria-hidden', 'true')
  probe.style.cssText = 'position:fixed;left:-9999px;top:0;width:0;height:0;overflow:hidden;pointer-events:none'
  const host = doc.body ?? doc.documentElement
  host.appendChild(probe)
  try {
    // 颜色走「探针解析」：自定义属性可能是 var() 链或 color-mix()，
    // 借一次 color 计算拿到绝对 rgb()，才能安全搬进不透明源文档。
    for (const key of Object.keys(COLOR_TOKENS)) {
      const raw = firstVar(styles, COLOR_TOKENS[key])
      if (raw === '') continue
      probe.style.color = raw
      const resolved = String(view.getComputedStyle(probe).color ?? '').trim()
      if (resolved !== '' && resolved !== 'rgba(0, 0, 0, 0)') theme[key] = resolved
    }
    for (const key of Object.keys(PLAIN_TOKENS)) {
      const raw = firstVar(styles, PLAIN_TOKENS[key])
      if (raw && !/var\(|[;{}<>]/u.test(raw)) theme[key] = raw
    }
  } finally {
    probe.remove()
  }
  return theme
}

// Keep vendor pseudo-elements in separate rules. An unknown pseudo-element
// would otherwise invalidate both selectors in the other engine.
const RANGE = ':where(input[data-mi-range])'
const TRACK = 'height:4px;border-radius:99px;background:linear-gradient(to var(--mi-dir,right),var(--mi-accent) var(--mi-stop),var(--mi-rail) var(--mi-stop))'
const THUMB = 'appearance:none;box-sizing:border-box;width:16px;height:16px;border:2px solid var(--mi-accent);border-radius:50%;background:var(--mi-bg);box-shadow:0 0 0 var(--mi-halo,0px) color-mix(in srgb,var(--mi-accent) 10%,transparent),0 1px 2px #0002'
const RANGE_CSS = `
  :where(input[type=range]){color:var(--mi-accent)}
  :where(label:not([class],[style]):has(>input[data-mi-range])){display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px}
  :where(label>input[data-mi-range]){flex:1 1 120px}
  :where(label:not([class],[style])>input[data-mi-range]+:is(output,mi-value,span:has(>mi-value)):last-child){min-width:5ch;text-align:end;font-variant-numeric:tabular-nums}
  :where(input[data-mi-range]:only-child){width:100%}
  :where(input[data-mi-range]){min-width:0;max-width:100%;margin:0;vertical-align:middle;height:32px}
  @media(forced-colors:none){
    @supports selector(input::-webkit-slider-thumb) or selector(input::-moz-range-thumb){
      ${RANGE}{
        appearance:none;background:transparent;border:0;padding:0 4px;border-radius:6px;
        --mi-rail:color-mix(in srgb,var(--mi-text) 15%,transparent);
        --mi-stop:calc(8px + var(--mi-range-ratio) * (100% - 16px))
      }
      :where(input[data-mi-range]:dir(rtl)){--mi-dir:left}
      ${RANGE}::-webkit-slider-runnable-track{${TRACK}}
      ${RANGE}::-moz-range-track{${TRACK}}
      ${RANGE}::-webkit-slider-thumb{${THUMB};margin-top:-6px}
      ${RANGE}::-moz-range-thumb{${THUMB}}
      @media(hover:hover){:where(input[data-mi-range]:enabled:hover){--mi-halo:3px}}
      :where(input[data-mi-range]:enabled:active){--mi-halo:5px;cursor:grabbing}
      @media(prefers-reduced-motion:no-preference){
        ${RANGE}::-webkit-slider-thumb{transition:box-shadow .12s ease}
        ${RANGE}::-moz-range-thumb{transition:box-shadow .12s ease}
      }
    }
  }
`

// Only change the control being used. No wrapper, entrance choreography or
// delayed values. Continuous inputs and SVG handles keep exact positioning.
const FEEDBACK_CSS = `
  :where(input[type=checkbox],input[type=radio]){vertical-align:-.1em;margin:0;margin-inline-end:.35em;width:1em;height:1em}
  :where(input[type=checkbox]:enabled,input[type=radio]:enabled,label:has(>input:is([type=checkbox],[type=radio]):enabled)){cursor:pointer}
  :where(input:disabled,textarea:disabled,select:disabled,button:disabled){opacity:.45;cursor:not-allowed}
  :where(input[type=number],output,mi-value,[data-iui-bar-label]){font-variant-numeric:tabular-nums}
  :where(summary:not([data-iui-output] *)){padding-block:4px}
  :where(summary)::marker{color:var(--mi-muted)}
  @media(hover:hover){
    :where(select:enabled:hover,textarea:enabled:hover,input:is(:not([type]),[type=text],[type=search],[type=number]):enabled:hover){border-color:var(--mi-outline)}
    :where(summary:hover)::marker{color:var(--mi-accent)}
  }
  :where(button:enabled:active){background:var(--mi-hover)}
  :where(button.mi-primary:enabled:active){background:var(--mi-primary-hover)}
  @media(pointer:coarse){
    :where(input,select,textarea){font-size:max(16px,var(--mi-size))}
    :where(button,select,textarea,input[data-mi-range],input:not([type]),input[type=text],input[type=number],input[type=search],summary):where(:not([data-iui-output] *)){min-height:44px}
  }
  @media(prefers-reduced-motion:no-preference){
    :where(button,select,textarea,input:not([type]),input[type=text],input[type=search],input[type=number]):where(:not([data-iui-output] *)){transition:background-color .12s ease,border-color .12s ease,box-shadow .12s ease,scale .12s ease}
    :where(button:not([class],[style]),button.mi-primary):where(:enabled:active){scale:.975}
    :where([mi-if]:not(svg,svg *,[hidden])){transition:opacity .14s ease-out}
    @starting-style{:where([mi-if]:not(svg,svg *,[hidden])){opacity:0}}
    :where(details)::details-content{opacity:0;transition:opacity .14s ease-out}
    :where(details[open])::details-content{opacity:1}
    :where(body:not(:has(input:is([type=range],[type=number]):is(:focus,:active),[mi-drag]:is(:active,:focus))) [data-iui-output=html] :is([data-iui-bar-fill],[data-iui-bar-label],[data-iui-chart-zero])){
      transition:height .16s ease-out,top .16s ease-out,bottom .16s ease-out
    }
  }
`

/**
 * 预设样式表：令牌 + 基础排版 + mi-* 组件词汇。
 * @param {ReturnType<typeof readHostTheme>} theme
 * @returns {string} 可内联的 CSS
 */
export function framePresetCss(theme) {
  const t = theme === undefined || theme === null ? FALLBACK : { ...FALLBACK, ...theme }
  const tone = (name, value) => `[data-tone=${name}]{--mi-tone:${value}}`
  return [
    ':root{',
    `--mi-bg:${t.bg};--mi-surface1:${t.surface1};--mi-surface2:${t.surface2};`,
    `--mi-text:${t.text};--mi-muted:${t.muted};--mi-faint:${t.faint};`,
    `--mi-border:${t.border};--mi-border-strong:${t.borderStrong};`,
    `--mi-accent:${t.accent};--mi-on-accent:${t.onAccent};--mi-link:${t.link};`,
    `--mi-success:${t.success};--mi-warn:${t.warn};--mi-danger:${t.danger};--mi-business:${t.business};`,
    `--mi-code-bg:${t.codeBg};--mi-font:${t.font};--mi-mono:${t.mono};`,
    `--mi-r-sm:${t.rsm};--mi-r-md:${t.rmd};--mi-r-lg:${t.rlg};`,
    `--mi-outline:${t.outline ?? t.borderStrong};--mi-input-edge:${t.inputEdge ?? t.borderStrong};--mi-hairline:${t.hairline ?? '0.5px'};`,
    `--mi-hover:${t.hover ?? 'color-mix(in srgb,var(--mi-text) 6%,transparent)'};--mi-primary-hover:${t.primaryHover ?? 'color-mix(in srgb,var(--mi-on-accent) 10%,var(--mi-accent))'};`,
    `--mi-focus:${t.focus ?? t.accent};--mi-tag:${t.tag ?? t.surface2};--mi-inline-code:${t.inlineCode ?? t.codeBg};`,
    `--mi-size:${t.size ?? '14px'};--mi-secondary:min(calc(var(--mi-size) - 1px),max(13px,calc(var(--mi-size) - 2px)));`,
    ...Object.entries(MARKDOWN_FONTS).map(([key, fallback]) => `--mi-type-${key}:${t[key] ?? fallback};`),
    `color-scheme:${t.scheme};`,
    '}',
    '*{box-sizing:border-box}',
    // 原生元素保持低优先级，作品的局部 CSS 可以单独覆盖任何一项。
    ':where(body){display:flow-root;margin:0;background:var(--mi-bg);color:var(--mi-text);font:var(--mi-type-base);overflow-wrap:anywhere;-webkit-font-smoothing:antialiased}',
    ':where(svg,canvas,video,button,input,select,textarea){max-width:100%}',
    ':where(button,input,select,textarea){font:var(--mi-size)/1.5 var(--mi-font);color:inherit;accent-color:var(--mi-accent);min-width:0}',
    ':where(button){display:inline-flex;justify-content:center;align-items:center;gap:4px;min-height:36px;padding:0 14px;border:.5px solid transparent;border-radius:var(--mi-r-md);box-shadow:inset 0 0 0 var(--mi-hairline) var(--mi-outline);background:transparent}',
    ':where(select,textarea,input:not([type]),input[type=text],input[type=number],input[type=search]){min-height:32px;padding:0 8px;border:.5px solid var(--mi-input-edge);border-radius:var(--mi-r-md);background:var(--mi-surface1)}',
    ':where(input,textarea)::placeholder{color:var(--mi-faint)}',
    ':where(summary,button:enabled,select:enabled,input[type=range]:enabled){cursor:pointer}',
    ':where(button.mi-primary){background:var(--mi-accent);color:var(--mi-on-accent);border:0;box-shadow:none}',
    '@media(hover:hover){:where(button:enabled:hover){background:var(--mi-hover)}:where(button.mi-primary:enabled:hover){background:var(--mi-primary-hover)}}',
    ':where(:focus-visible){outline:2px solid var(--mi-focus);outline-offset:-2px}',
    RANGE_CSS,
    FEEDBACK_CSS,
    'mi-calc,mi-if:not([mi-if]),[mi-if][hidden]{display:none!important}',
    ':where(mi-chart,mi-table,mi-diagram,mi-slider){display:block;min-width:0;max-width:100%}',
    ':where(mi-slider>label){display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
    ':where(mi-slider input){min-width:0;flex:1 1 120px}',
    ':where(circle[mi-drag]){cursor:grab;touch-action:none;user-select:none}',
    ':where(circle[mi-drag]:active){cursor:grabbing}',
    ':where(mi-chart,mi-table,mi-diagram){--dsw-alias-label-primary:var(--mi-text);--dsw-alias-label-secondary:var(--mi-muted);--dsw-alias-bg-layer-1:var(--mi-bg);--dsw-alias-border-l2:var(--mi-border);--dsw-alias-brand-primary:var(--mi-accent);--dsw-static-deepseek-500:var(--mi-accent);--dsw-font-family:var(--mi-font);--dsw-font-markdown-base:var(--mi-type-base);--dsw-font-markdown-table:var(--mi-type-table);--dsw-font-markdown-table-head:var(--mi-type-table-head)}',
    ':where(h1,h2,h3){margin:32px 0 16px}',
    ...['h1', 'h2', 'h3', 'h4'].map(tag => `:where(${tag}){font:var(--mi-type-${tag})}`),
    ':where(h4,h5,h6,p,ul,ol,pre){margin:16px 0}',
    ':where(h5,h6){font:var(--mi-type-h4)}',
    ':where(strong){font-weight:600}',
    ':where(ul,ol){padding-inline-start:18px}',
    ':where(li + li){margin-top:6px}',
    ':where(li)::marker{color:var(--mi-muted)}',
    ':where(a){color:var(--mi-link);font-weight:500;text-decoration:none}',
    ':where(small,.mi-muted){font:var(--mi-type-small);color:var(--mi-muted)}',
    ':where(code){font-family:var(--mi-mono);font-size:.875em;padding:0 5px;border:.5px solid var(--mi-border);border-radius:var(--mi-r-sm);background:var(--mi-inline-code)}',
    ':where(pre){padding:12px;border-radius:var(--mi-r-md);background:var(--mi-code-bg);overflow:auto}',
    ':where(pre code){padding:0;border:0;background:none}',
    // DSH 在三列以内铺满正文。宽表只在自身滚动，避免把整个文档横向撑开。
    ':where(table){border-collapse:collapse;width:100%;max-width:100%;font:var(--mi-type-table)}',
    // mi-table 已有自己的滚动区和键盘提示，不在表内再加一层滚动。
    ':where(table:not(.miopiik-table-scroll table):has(> :is(thead,tbody,tfoot) > tr > :nth-child(4))){display:block;overflow-x:auto;overscroll-behavior-x:contain}',
    ':where(th,td){box-sizing:content-box;min-width:min(100px,max(0px,50vw - 24px));max-width:min(320px,30vw);padding:10px 16px;text-align:start;border-bottom:.5px solid var(--mi-border-strong);vertical-align:top}',
    ':where(table:has(tr > :nth-child(3):last-child) :is(th,td)){min-width:min(100px,max(0px,33vw - 28px))}',
    ':where(th){font:var(--mi-type-table-head);border-color:var(--mi-outline)}',
    ':where(th:first-child,td:first-child){padding-inline-start:0}',
    ':where(td:last-child,table:has(tr > :nth-child(4)) th:last-child){padding-inline-end:0}',
    ':where(blockquote){margin:16px 0 0;padding-inline-start:14px;border-inline-start:2px solid var(--mi-faint)}',
    ':where(hr){margin:32px 0;height:.5px;border:0;background:var(--mi-border-strong)}',
    ':where(img){max-width:100%;border-radius:var(--mi-r-sm)}',
    ':where(body,li,blockquote)>:where(:first-child){margin-block-start:0}',
    ':where(body,li,blockquote)>:where(:last-child){margin-block-end:0}',
    '.mi-card{padding:12px 14px;border:1px solid var(--mi-border);border-radius:var(--mi-r-lg);background:var(--mi-surface1)}',
    '.mi-card>.mi-card-title{display:block;margin:0 0 6px;font:var(--mi-type-table-head);color:var(--mi-text)}',
    '.mi-row{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-start}',
    '.mi-row>*{flex:1 1 0;min-width:0}',
    '.mi-grid{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr))}',
    '.mi-metric{padding:10px 12px;border:1px solid var(--mi-border);border-radius:var(--mi-r-lg);background:var(--mi-surface1)}',
    '.mi-metric .mi-label{display:block;font-size:11px;letter-spacing:.2px;color:var(--mi-muted)}',
    // value 用 inline-block：unit 作为兄弟节点写时也能并排（实测模型常写成 <span class="mi-value">0</span><span class="mi-unit">次</span>）
    '.mi-metric .mi-value{display:inline-block;margin-top:2px;font-size:21px;font-weight:600;line-height:1.2;font-variant-numeric:tabular-nums}',
    '.mi-metric .mi-unit{margin-left:3px;font-size:12px;font-weight:400;color:var(--mi-muted)}',
    inlineMarkCss(),
    '.mi-badge{display:inline-block;max-width:100%;padding:0 .65em;border-radius:999px;background:var(--mi-tag);color:var(--mi-text);font:500 .9em/1.5 var(--mi-font)}',
    '.mi-callout{padding:9px 12px;border:1px solid var(--mi-border);border-left:2px solid var(--mi-border-strong);border-radius:var(--mi-r-md);background:var(--mi-surface1);color:var(--mi-muted);font:var(--mi-type-table)}',
    '.mi-callout .mi-callout-title{display:block;margin-bottom:3px;color:var(--mi-text);font:var(--mi-type-table-head)}',
    '.mi-progress{height:6px;border-radius:99px;background:var(--mi-surface2);overflow:hidden}',
    '.mi-progress>i{display:block;height:100%;border-radius:99px;background:var(--mi-accent)}',
    '.mi-divider{height:1px;margin:14px 0;background:var(--mi-border)}',
    '[data-tone]{--mi-tone:var(--mi-muted)}',
    tone('brand', 'var(--mi-accent)'),
    tone('success', 'var(--mi-success)'),
    tone('warn', 'var(--mi-warn)'),
    tone('danger', 'var(--mi-danger)'),
    tone('business', 'var(--mi-business)'),
    '.mi-badge[data-tone]{color:color-mix(in srgb,var(--mi-tone) 53%,var(--mi-text));background:color-mix(in srgb,var(--mi-tone) 12%,transparent)}',
    '.mi-callout[data-tone]{border-left-color:var(--mi-tone)}',
    '.mi-progress[data-tone]>i{background:var(--mi-tone)}',
    '.mi-metric[data-tone] .mi-value{color:var(--mi-tone)}',
  ].join('')
}

/** 注入用的完整 <style> 标签（含标记属性，便于测试与去重排查）。 */
export function framePresetStyle(theme) {
  return '<style ' + FRAME_PRESET_ATTR + '="1">' + framePresetCss(theme) + '</style>'
}
