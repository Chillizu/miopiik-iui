/**
 * MiOpIIk IUI for DeepSeek Harness — independent, zero-tool presentation plugin.
 * The host supplies the output convention; rendering is entirely client-side.
 */
import { IUI_PROMPT_EXAMPLES } from './examples.js'

export { IUI_PROMPT_EXAMPLES }

/**
 * 常驻章程：只保留可操作的表达规则与最低限度正确语法。
 * 长示例和完整属性细节放在按需层（IUI_VISUAL_GUIDANCE），避免默认上下文被示例占满。
 */
export const IUI_CHARTER = [
  `按用户原话答。Markdown 文字和嵌入图形共用一条阅读流，是否出现、放在哪段由你按内容判断。用户明确只要纯文字时遵从。一句话或短段足以答完就保持文字。无需介绍格式，正文讲结论、原因和衔接，不复述组件里的内容。即使界面无法显示，读者也应能看懂关键结论。`,
  `无需用户点名 IUI。即兴讨论也能主动配图。用户想“自己试试”“改个条件看看”且可本地计算时，直接在回答里给可操作的控件与联动结果，让用户自己判断。无需让用户手算或另开项目。只讨论、先不写代码时也可在对话里试，不生成项目代码。可直接展示实际成果时优先看成果。示意和假设要标明，区分已经验证和仍未知。操作只改当前片段，不代表用户确认、发消息或修改项目。`,
  `两个以上方案的权衡可以并排看，条件分支、角色和依赖用 diagram，过程用 steps，时间重叠用 interval。逐格核对用 table，量和趋势用 chart（kind 取 bar/line/donut/interval）。用 card、grid、row、column、metric、details、callout、empty、views 自己拼。不限块数，按需混排不同形式。不要把所有内容都压成表格，不要为了形式多样而重复信息。`,
  `条件变化值得观察时，用同一份 state 和 derive 驱动控件、图与读数。两个短 view 就能对照改期前后，如「新版：待确认」。核对单位、默认值、对照值和边界值。正文、图、读数和文字回退用同一组结果。`,
  `用 Markdown 代码围栏，单独一行三个反引号加 iui 开头，末行三个反引号。不要用尖括号标签代替围栏。内部用 miopiik-ml 写 <ui density="auto" fallback="核心解释">…</ui>，fallback 必填。详细语法与示例按需调用 miopiik-iui-syntax skill，表达界面只用本说明和该技能。遇到不确定的属性，省略或换成已知组件，不要为了画界面去查源码。`,
  `<state name="x" value="4"/> 声明初值，<derive name="y" expr="round($state.x * 2, 1)"/> 计算，结果也从 $state.y 读取。metric 的 value 只写绑定，单位另写 unit，禁止双花括号插值。<slider bind="$state.x" min="0" max="10" step="1"/> 调连续量，segmented 切换离散选项，写 options='[{"label":"慢","value":1},{"label":"快","value":2}]'，toggle 绑定布尔。views 包 <view label="方案">…</view>。显隐写 when="$state.mode" is="short"。表达式支持四则、比较、&&、||、! 和 ?:，属性中转义 <、>、&，选项用 JSON。`,
  `drawing 是固定画布，写 width/height/label。rect、circle、label 用 at="[x,y]"，line 用 from/to，线宽用 stroke-width。用 <label at="[20,30]" text="说明"/> 写字，label.size 8–64 或省略，align 只用 start/middle/end。fill/stroke 只用 text/muted/border/surface/accent/neutral/success/warning/danger/info/none，不写十六进制颜色或 CSS 颜色。长文字放在画布外。`,
  `每片最多 120 节点、6 层、60 图表点、200 表格行、16KB state、6 个视图/选项、6 泳道、24 关系图节点、24 连线、64 个 drawing 图元、2000 字文本、64 个 derive。禁止自定义脚本、样式、网络和工具调用。`,
].join('\n')

/** 鼓励程度：只调整模型使用 IUI 的主动程度，不改变语法与渲染能力。 */
export const IUI_ENCOURAGEMENT_LEVELS = Object.freeze(['restrained', 'balanced', 'eager'])
export const IUI_DEFAULT_ENCOURAGEMENT = 'balanced'
const IUI_ENCOURAGEMENT_TEXT = Object.freeze({
  restrained: '克制使用 IUI：用户明确要求时满足；否则仅当界面确实能帮助理解关键关系、空间或操作时使用。能用简短文字清楚回答就不必出块，但不要因为克制而拒绝用户明确要求的创作。',
  balanced: '',
  eager: '积极寻找适合 IUI 的表达机会：只要界面能为比较、过程、空间、创作或条件探索带来具体帮助，就可主动使用，不必等用户点名。先选读者任务和最合适的形式；不要为了提高出块率、组件数量或形式多样性而添加没有信息增益的界面。',
})

/**
 * 返回某一鼓励程度下的常驻章程。balanced 与原始章程完全一致。
 * @param {string} level - restrained | balanced | eager
 */
export function iuiCharter(level = IUI_DEFAULT_ENCOURAGEMENT) {
  const guidance = IUI_ENCOURAGEMENT_TEXT[level] ?? ''
  return guidance === '' ? IUI_CHARTER : `${guidance}\n${IUI_CHARTER}`
}

/**
 * 按需指引：构图方法、完整属性细节、语法避坑与模式示例。
 * 仅在 profile 打开「增强视觉构思」（enhancedVisuals）时注入 system prompt，
 * 同一份内容也作为 miopiik-iui-syntax skill 的按需内容。
 */
export const IUI_VISUAL_GUIDANCE = [
  `到这里已经有本次表达所需的语法。直接生成围栏，不要为确认属性再调用命令、搜索文件或读取其他安装版本。布局对照可用 segmented 切换 drawing 内两个 view，各自写 value。共同元素放外层；不确定的样式属性直接省略。`,
  `本指引用于在现有 IUI 白名单内构思、组合和校验界面。示例是模式参考，不是模板：借用适合当前任务的语法和表达原则，不照搬题材、数据、配色或组件组合。先决定读者要比较、跟随过程、理解空间、试一个条件、查明细还是感受一个场景，再选形式；不必为了形式多样增加无信息增益的界面。`,
  `选择时不要机械映射，可参考：少量方案用 card 或 views；强调数值差异用 chart；逐格核对多字段才优先 table；先后过程用 steps，分支、依赖或角色关系才用 diagram；数值随时间用 line，区间重叠用 interval；空间和短草图用 drawing，长文本和可重排内容用正常文字与布局组件；只有条件改变会产生有意义的可见差异时才加 segmented、toggle、slider 或 views。初始状态要能独立读懂。`,
  `row、column、grid、card、views、steps、details、callout、empty、数据组件和 drawing 可按语义自由组合；同一回答可在不同位置用不同形式，同一话题也可多块，但不要重复信息来凑数。一个界面最好有一个主表达，辅以少量读数、细节或提示。`,
  `同一数据可以有多个视角：只有每个视角回答不同问题时才用 views 放多种呈现（如占比、数量和明细），共享同一份 state、derive 或已核对的数据，切换时数值一致。不要为了展示视图切换而复制无差别内容。`,
  `控件的初值、单位和结果要和正文、fallback 一致；条件改变时，图、读数和解释读取同一份 state 或 derive。离散条件用 segmented/views，连续变量用 slider，布尔开关用 toggle，文本过滤用 input；只有变化值得观察时才加控件。控件只改当前片段，不联网、不发送消息、不调用工具。不要暗示不同块或不同对话共享状态。`,
  `chart 的 kind 只用 bar/line/donut/interval；table 同时写 columns 和 rows；占比非负且合计大于零；delta 只有明确好坏时才给 tone。区间图行格式是 [轨道名, 起点, 终点, 标签, 可选色调]；line 多系列最多 4 条，每条至少两个按横坐标排序的点，优先共享同一组横坐标。时间重叠用 <chart kind="interval" label="共享时间轴" series='[["甲",0,2,"准备"],["乙",1,3,"执行","success"]]'/>；区间图或线性折线可加 scrub、marks、bind、cursor，仅当交互确有帮助时使用；给 slider 或带 scrub 的图写 play 可启动播放。`,
  `diagram 用于有分支、汇合或角色交接的关系：先写 node(id、label、note)，再写 edge(from、to、label、kind)，可用 lane 分组；node 和 edge 可用 when 按状态显隐。线性步骤优先 steps 包 step（step 支持 title、note、tone），不要把所有步骤都画成关系图。`,
  `drawing 是固定坐标画布，适合草图、剖面、位置关系、信息图和局部界面概念，不是响应式页面。用 rect/circle/line/path/label 和 repeat/view 组合；坐标尽量用 at/from/to/points 共享一份 [x,y]，label 用 dx/dy/align 贴近对象；画布宽高要考虑窄屏可读性。当前 drawing 没有 group、rotate 属性、文字自动换行或箭头头部；需要旋转位置时用支持的表达式计算坐标，不要写不存在的属性。`,
  `长聊天记录、复杂输入界面、长列表和需要对齐、换行的内容不要硬算像素或拆成多张画布：只用少量短消息或代表元素画局部示意，或改用文字、card、views、details 说明结构，并说明固定画布只是示意。当前 row/column 没有对齐/换行属性，容器没有通用 padding/背景属性；不要用大段空白列伪造响应式左右对齐。如果无法忠实实现，简短说明取舍，给出能力内最有用的近似。`,
  `属性里的 JSON 用单引号包双引号：options='[{"label":"快","value":"fast"}]'；<state> 字符串初值写 value='"fast"'；expr 里的 <、>、& 写 &lt;、&gt;、&amp;。算式支持四则、^、比较、&&、||、! 和 ?:；数值函数 round/min/max/clamp/abs/floor/ceil/exp/sqrt/hypot，角度与三角函数、数组函数见附录；不要写不存在的函数。`,
  `动态正文先用 derive 拼好整句，再写 <text text="$state.sentence"/>；图内坐标、标签、颜色可用局部算式，图外 text 用字面量或完整绑定。共享 derive 写在 views 外；随情景变化且同名的 derive 可写在绑定 views 的每个 view 内。views 写 bind="$state.名称" 时各 view 写不同 value；drawing 的 view 用来切换图层。`,
  `只在数值模拟、教学或几何作图时使用数理函数（不要强行引入公式）：四则、乘方 ^、比较和 ?:；round、min、max、clamp、abs、floor、ceil、exp、sqrt、hypot；角度用弧度和常量 pi，可用 sin/cos/tan/asin/acos/atan/atan2；坐标可用 polar(中心, 半径, 弧度) 或 rotate(已有点, 中心, 弧度)，零角朝右、画布正角顺时针；积累量用 accumulate([[起点,净速率],[改速时刻,新速率],[终点,0]], 初始存量)；数组用 len/at/gather/join/zip/dot/matvec/scale/softmax/roundEach。先用一组可复算假设，正文、图、读数与 fallback 同源，并核对默认值、对照值和边界值。`,
  `repeat 的可复用图元：<repeat items="$state.points"><circle cx="$data.item.x" cy="30" r="4"/><label x="$data.item.x" y="50" text="$data.item.name"/></repeat>；items 取数组，$data.index 从 0 开始，总展开仍受 drawing 图元预算限制。`,
  `button 只支持本地 set/append/pop/reset/copy；details 用于折叠补充细节；callout 用 tone/title/text 加子内容表达简短结论或提醒；badge、icon、emphasis、code、link 是行内元素。`,
  `发布前检查：是否真正帮助读者、是否只重复了正文；默认状态与对照、边界状态是否可读且数据一致；窄屏和固定画布是否可读；是否使用未知标签、属性、颜色或外部动作；fallback 是否保留关键内容、预算是否有余量。属性不确定时简化，或在可用时查 miopiik-iui-syntax。`,
  `下面每个示例开头标注了它示范的模式；它们是模式参考而非固定模板，请按当前任务替换主题、删减组件或混排。`,
  ...IUI_PROMPT_EXAMPLES,
].join('\n')

// Match DSH's Standard Schema and settings wire format without a runtime dependency.
const VOLATILE_WRITE = Symbol.for('cosmokit.volatile.write')
const visualField = Object.freeze({
  uid: 2,
  type: 'boolean',
  meta: { default: false, volatile: true },
  toJSON() { return { uid: this.uid, refs: { [this.uid]: { type: this.type, meta: { ...this.meta } } } } },
})
const encouragementField = Object.freeze({
  uid: 3,
  type: 'string',
  meta: { default: IUI_DEFAULT_ENCOURAGEMENT, volatile: true },
  toJSON() { return { uid: this.uid, refs: { [this.uid]: { type: this.type, meta: { ...this.meta } } } } },
})

function validateConfig(raw) {
  const config = raw ?? {}
  if (typeof config !== 'object' || Array.isArray(config)) return { issues: [{ message: 'Expected an object' }] }
  if (config.enhancedVisuals !== undefined && typeof config.enhancedVisuals !== 'boolean') {
    return { issues: [{ message: 'Expected a boolean', path: ['enhancedVisuals'] }] }
  }
  if (config.encouragement !== undefined && !IUI_ENCOURAGEMENT_LEVELS.includes(config.encouragement)) {
    return { issues: [{ message: 'Expected restrained, balanced, or eager', path: ['encouragement'] }] }
  }
  let enabled = config.enhancedVisuals ?? false
  const enhancedVisuals = Object.freeze({
    get: () => enabled,
    [VOLATILE_WRITE](next) { enabled = next },
  })
  let encouragement = config.encouragement ?? IUI_DEFAULT_ENCOURAGEMENT
  const encouragementValue = Object.freeze({
    get: () => encouragement,
    [VOLATILE_WRITE](next) { encouragement = next },
  })
  return { value: { ...config, enhancedVisuals, encouragement: encouragementValue } }
}

export const Config = Object.assign((raw) => {
  const checked = validateConfig(raw)
  if (checked.issues !== undefined) throw new TypeError(checked.issues[0].message)
  return checked.value
}, {
  uid: 1,
  type: 'object',
  meta: { default: {} },
  dict: { enhancedVisuals: visualField, encouragement: encouragementField },
  '~standard': { version: 1, vendor: 'schemastery', validate: validateConfig },
  toJSON() {
    const field = visualField.toJSON()
    const level = encouragementField.toJSON()
    return { uid: this.uid, refs: {
      ...field.refs,
      ...level.refs,
      [this.uid]: { type: this.type, meta: structuredClone(this.meta), dict: { enhancedVisuals: field.uid, encouragement: level.uid } },
    } }
  },
})

export function apply(ctx, config) {
  ctx.inject(['systemPrompt'], (scope) => {
    scope.systemPrompt.section({
      name: 'miopiik-iui:render-contract',
      order: 670,
      // The charter carries literal braces, fences and attribute quotes; it is
      // not a DSH prompt template, so interpolation stays off.
      interpolate: false,
      text: () => {
        const setting = config?.encouragement
        const level = typeof setting?.get === 'function' ? setting.get() : setting
        return iuiCharter(level)
      },
    })
    scope.systemPrompt.section({
      name: 'miopiik-iui:visual-guidance',
      order: 671,
      interpolate: false,
      text: () => {
        const setting = config?.enhancedVisuals
        const enabled = typeof setting?.get === 'function' ? setting.get() : setting
        return enabled === true ? IUI_VISUAL_GUIDANCE : ''
      },
    })
  })
  ctx.inject(['skills'], (scope) => {
    scope.skills.register({
      name: 'miopiik-iui-syntax',
      description: 'MiOpIIk IUI syntax, components, layout composition, freeform drawing, interactive examples, and validation rules for charts, tables, diagrams, and local controls.',
      whenToUse: 'When writing or editing an iui fenced block for DSH Web chat, especially when choosing among forms or composing a custom layout.',
      content: IUI_VISUAL_GUIDANCE,
      source: 'bundled',
    })
  })
}
