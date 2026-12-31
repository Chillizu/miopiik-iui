/**
 * MiOpIIk IUI for DeepSeek Harness — independent, zero-tool presentation plugin.
 * The host supplies the output convention; rendering is entirely client-side.
 */
// 保留公开导出供文档、测试与离线回放使用。模型的三个入口都不引用样本。
export { IUI_PROMPT_EXAMPLES } from './examples.js'

import { IUI_PRINCIPLES, IUI_ENCOURAGEMENT_TEXT, IUI_DEFAULT_ENCOURAGEMENT, IUI_VISUAL_GUIDANCE, readSetting } from './presentation.js'
export * from './presentation.js'

// Enough for a standalone illustration or a small interactive piece without a skill lookup.
export const IUI_BASICS = [
  'Markdown 正文可直接用 mark、mi-tag、mi-number、mi-meter（value 0–100）、mi-icon（Lucide 图标名用 name）。其余 HTML 只在 html 围栏内渲染，可自由组合 HTML、局部 CSS 和内联 SVG。源码用 text 围栏。仅为渲染无需查源码。',
  '跟随 DSH 主题，可用 --mi-text、--mi-muted、--mi-bg、--mi-border、--mi-accent。兼顾窄屏。可选布局类 .mi-stack 纵排、.mi-wrap 折行、.mi-grid 自适应分栏、.mi-flow 自动用箭头串联直接子项。',
  '同一围栏内 input、select 用 name 命名状态，英文字母开头，初值和范围用原生属性。表达式读 $state.name，支持四则、比较、条件表达式、round、min、max、clamp。mi-calc 用 name、expr 定义派生值，mi-value 用 expr 显示值，mi-if 属性控制显隐。联动内容共享状态，核对初值与边界。mi- 元素写结束标签。',
  '另有 mi-chart、mi-table、自动连线的 mi-diagram、SVG 拖动与动态变换。仅缺扩展语法时查 miopiik-iui-syntax。交互只影响当前片段，不代表用户授权。围栏内禁止脚本、事件属性、联网、跳转和提交。',
].join('\n')

export const IUI_CHARTER = IUI_PRINCIPLES + '\n' + IUI_BASICS
export function iuiCharter(level = IUI_DEFAULT_ENCOURAGEMENT) {
  const guidance = Object.hasOwn(IUI_ENCOURAGEMENT_TEXT, level) ? IUI_ENCOURAGEMENT_TEXT[level] : ''
  return guidance === '' ? IUI_CHARTER : guidance + '\n' + IUI_CHARTER
}


// One optional reference. No task router, examples or extra model call for basic rendering.
export const IUI_SYNTAX_REFERENCE = [
  '行内仅包短文本。mi-tag 的 shape 可取 pill/box。mi-meter 自带读数，和 mi-icon 一样留空。tone 可用 neutral/success/warn/danger/brand/blue/purple/pink/teal。mi-icon 的 name 支持 Lucide 图标名及旧名 clock/check/alert/info/calendar/star/flag/pin/x/dot/arrow-right/spark/chart/layers/shield/inbox/drop/bean/milk/leaf/sun/moon/bolt，可加 label。',
  'JSON 属性外用单引号，内部用双引号。表达式可用 HTML 转义。',
  '布局类可嵌套，gap 改间距。.mi-grid 用 --mi-min 设最小列宽。.mi-flow 直接子项用 HTML 容器，自动加前置箭头。.mi-primary 按钮使用 --mi-accent 和 --mi-on-accent。',
  '状态名唯一，英文字母开头，可含数字和下划线，最长 64。input 的 range、number 为数字，checkbox 为布尔，text、search 为文本。同名 radio 和单选 select 取选中项 value，数值选项转数字。mi-slider 接受 name、label、min、max、step、value。含绑定的片段用 button type=reset 恢复初值。',
  '派生量不可循环。mi-if 属性或 mi-if 元素的 expr 仅布尔真时显示。另支持 ^、&&、||、! 和 ?:。abs、floor、ceil、exp、sqrt、hypot。弧度制用 pi 和 sin/cos/tan/asin/acos/atan/atan2。polar 取中心、半径、弧度，rotate 取点、中心、弧度。数组函数 len、at、gather、join、zip、dot、matvec、scale、softmax、roundEach、accumulate。',
  'SVG 用 viewBox，defs 和 use 复用，id 唯一。circle 用 mi-drag 命名拖动点，cx、cy 为起点。at($state.点名, 下标) 以 0、1 取横纵坐标。rect/use 用 mi-x、mi-y、mi-width、mi-height，text/tspan 用 mi-x、mi-y，circle/ellipse 用 mi-cx、mi-cy，circle 用 mi-r，rect/ellipse 用 mi-rx、mi-ry，line 用 mi-x1、mi-y1、mi-x2、mi-y2。',
  'g 或 use 在原 transform 后依次追加 mi-translate（[x,y]）、mi-rotate（度数或[度数,cx,cy]）、mi-scale（倍数或[sx,sy]）。用数值表达式，可嵌套 g。mi-draw 控制几何图元描边进度，mi-opacity 控制透明度，取 0–1。',
  'mi-chart 的 kind 取 bar/line/donut/interval，series 接受 JSON、数组表达式或状态引用。点为数值或[标签,值]。line 的 x-scale 为 linear 时按 x 升序写 [x,y]，单位用 x-unit、y-unit。interval 每项为[泳道,开始,结束,标签,可选色调]，domain 给范围。线性折线与区间用 cursor 定位游标，或 scrub 命名可拖游标，可加 name、value 绑定状态与初值，marks 为[时间,标签]列表，play 为 0.5–60 秒。',
  'mi-table 用 columns 标题数组、rows 二维数组，均可引用状态。filter 引用文本状态。mi-diagram 里用 mi-lane 分列，列内用 mi-node，列写 label。节点写 id、label，可附 note，内部可放 mi-icon、HTML、SVG 和控件，已有 strong 标题可省 label。mi-edge 与列平级，用 from、to 引用节点 id，可加 label。',
  '单片最多 120 个扩展与命名控件、64 个派生量、16KB 状态。单表 12 列 200 行，单图 60 个点，关系图 6 列、24 个节点、24 条连线。',
].join('\n')

export function apply(ctx, config) {
  ctx.inject(['systemPrompt'], (scope) => {
    scope.systemPrompt.section({
      name: 'miopiik-iui:render-contract',
      order: 670,
      // Pass syntax and binding names through literally.
      interpolate: false,
      text: () => iuiCharter(readSetting(config?.encouragement)),
    })
    scope.systemPrompt.section({
      name: 'miopiik-iui:visual-guidance',
      order: 671,
      interpolate: false,
      text: () => readSetting(config?.enhancedVisuals) === true ? IUI_VISUAL_GUIDANCE : '',
    })
  })
  ctx.inject(['skills'], (scope) => {
    scope.skills.register({
      name: 'miopiik-iui-syntax',
      description: 'IUI syntax for marks, layout, controls, expressions, SVG bindings, charts, tables and connected diagrams.',
      whenToUse: 'Only for missing extension syntax. Skip for native HTML, CSS, SVG and known bindings.',
      content: IUI_SYNTAX_REFERENCE,
      source: 'bundled',
    })
  })
}
