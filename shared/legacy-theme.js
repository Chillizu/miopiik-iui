export function extraThemeCss() {
  const FLOW_ITEM = ':not([hidden],style,script,template,mi-calc,input[type=hidden])'
  const FOLLOWER = `.mi-flow > ${FLOW_ITEM} ~ ${FLOW_ITEM}`
  const tone = (name, value) => `[data-tone=${name}]{--mi-tone:${value}}`
  return [
    'mi-calc,mi-if:not([mi-if]),[mi-if][hidden]{display:none!important}',
    ':where(mi-chart,mi-table,mi-diagram,mi-slider){display:block;min-width:0;max-width:100%}',
    ':where(mi-slider>label){display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
    ':where(mi-slider input){min-width:0;flex:1 1 120px}',
    ':where(circle[mi-drag]){cursor:grab;touch-action:none;user-select:none}',
    ':where(circle[mi-drag]:active){cursor:grabbing}',
    ':where(mi-chart,mi-table,mi-diagram){--dsw-alias-label-primary:var(--mi-text);--dsw-alias-label-secondary:var(--mi-muted);--dsw-alias-bg-layer-1:var(--mi-bg);--dsw-alias-border-l2:var(--mi-border);--dsw-alias-brand-primary:var(--mi-accent);--dsw-static-deepseek-500:var(--mi-accent);--dsw-font-family:var(--mi-font);--dsw-font-markdown-base:var(--mi-type-base);--dsw-font-markdown-table:var(--mi-type-table);--dsw-font-markdown-table-head:var(--mi-type-table-head)}',
    '.mi-metric{padding:10px 12px;border:1px solid var(--mi-border);border-radius:var(--mi-r-lg);background:var(--mi-surface1)}',
    '.mi-metric .mi-label{display:block;font-size:11px;letter-spacing:.2px;color:var(--mi-muted)}',
    // value 用 inline-block：unit 作为兄弟节点写时也能并排（实测模型常写成 <span class="mi-value">0</span><span class="mi-unit">次</span>）
    '.mi-metric .mi-value{display:inline-block;margin-top:2px;font-size:21px;font-weight:600;line-height:1.2;font-variant-numeric:tabular-nums}',
    '.mi-metric .mi-unit{margin-left:3px;font-size:12px;font-weight:400;color:var(--mi-muted)}',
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
    `
  @media(prefers-reduced-motion:no-preference){
    :where(body:not(:has(input[type=range]:focus,[mi-drag]:focus)) svg :is([mi-draw],[mi-opacity])){
      transition:stroke-dashoffset .32s ease-out,opacity .18s ease-out
    }
    :where([mi-if]:not(svg,svg *,[hidden])){transition:opacity .14s ease-out}
    @starting-style{:where([mi-if]:not(svg,svg *,[hidden])){opacity:0}}
    :where(body:not(:has(input:is([type=range],[type=number]):is(:focus,:active),[mi-drag]:is(:active,:focus))) [data-iui-output=html] :is([data-iui-bar-fill],[data-iui-bar-label],[data-iui-chart-zero])){
      transition:height .16s ease-out,top .16s ease-out,bottom .16s ease-out
    }
  }
  :where(label:not([class],[style])>input[data-mi-range]+:is(output,mi-value,span:has(>mi-value)):last-child){min-width:5ch;text-align:end;font-variant-numeric:tabular-nums}
  :where(input[type=number],output,mi-value,[data-iui-bar-label]){font-variant-numeric:tabular-nums}
  :where(.mi-stack,.mi-grid,.mi-wrap,.mi-flow){gap:12px;min-width:0}
  :where(.mi-wrap,.mi-flow){gap:8px}
  :where(.mi-wrap:not([hidden]),.mi-flow:not([hidden])){display:flex;align-items:center;flex-wrap:wrap}
  :where(:is(ol,ul):is(.mi-wrap,.mi-flow)){list-style:none;padding-inline-start:0}
  :where(:is(.mi-wrap,.mi-stack,.mi-flow,.mi-grid)>*){min-width:0;max-width:100%;margin-block:0}
  :where(${FOLLOWER}){position:relative;margin-inline-start:1.5em;max-width:calc(100% - 1.5em)}
  :where(${FOLLOWER})::before{
    content:"→" / "";position:absolute;inset-inline-start:-1.5em;top:50%;transform:translateY(-50%);
    width:1.5em;text-align:center;line-height:1;color:var(--mi-muted);pointer-events:none
  }
  :where(${FOLLOWER}:dir(rtl))::before{content:"←" / ""}
    `,
  ].join('')
}
