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
  '按用户原话答。Markdown 文字和嵌入图形共用一条阅读流；是否出现、放在哪个段落，由你按内容判断。用户只要一句话或纯文字时就用文字；明确要看图或亲手试时，给能回答问题的最小图形或组件。无需介绍格式，也不要为了画界面去查源码；需要完整语法或示例时可调用 miopiik-iui-syntax skill。',
  '只要回答里有能用 iui 表达得更直观的关系——对象间的流向或角色关系、两个以上方案的权衡、条件分支、数值/时间范围/状态变化、需要读者亲手切换查看，或即兴讨论中能增强表达的点——无需用户点名 IUI，也无需等到话题成形或“明显更容易看懂”，就在相关段落主动给紧凑界面。只有一句话就能答完、没有任何可呈现关系，或用户明确只要文字时才保持文字。一个关键状态可直接写明，例如「新版：待确认」；进度未知就照实写；几项固定事实直接用小表；分类差异用柱图，趋势用折线，区间重叠用时间轴，空间结构用 drawing，流向用 diagram。正文只讲结论与原因，不复述组件里的内容。',
  '条件改变后值得对照结果时，以一个控件切换图、读数和解释。两个短 view 也能说明变化，例如改期前 2/2 已确认，改期后 0/2，旧确认留在历史。连续变量用滑块，离散情景用选项。先给看得懂的初值，把相关控件和读数放在主图旁，共用一份 state 和 derive；图中的位置、范围或显隐应随操作而变。',
  '先核对题设、数据来源、单位和等号归属，再核对默认值、一个对照值和边界值。正文、图、读数和文字回退用同一组结果。题目给了固定数字时，先用算好的值画图或填表；用假设说明原理时标明示意。',
  '用 Markdown 代码围栏包住 miopiik-ml 的 <ui density="auto" fallback="一句话保留核心解释">…</ui>：围栏单独一行以三个反引号加 iui 开头，再以单独一行的三个反引号收尾；不要用尖括号标签代替围栏。fallback 必填，和正文结论一致。drawing 用 width/height/label，图内可用 <view label="条件" caption="变化的解释">…</view> 切换图层；需要联动图外内容时给 drawing 写 bind="$state.mode"，各 view 写不同的 value。',
  '交互只有一种模型：控件写 $state，其余读 $state。<state name="x" value="4"/> 声明初值，<derive name="y" expr="round($state.x * 2, 1)"/> 命名计算；slider 写 bind/min/max/step，segmented 的 options 用合法 JSON 如 options=\'[{"label":"短","value":"short"}]\'，toggle 绑定布尔。button 只在用户触发时做 set/append/pop/reset/copy。控件只改当前片段，不产生消息。',
  '数字关系用 metric、table（同时写 columns 和 rows）和 chart（kind 取 bar/line/donut/interval）。占比要求各项非负且合计大于零；指标 delta 只有明确好坏时才给 tone。图表自带「查看数据」，需要逐项核对时可提示读者展开。过程用 steps 包 step；对照用 views 包 view；关系用 diagram（node 配 edge，可用 lane 分组）；补充细节用 details。',
  '绘图把同一位置写成一份 [x,y]：圆、矩形、标签用 at，线段用 from/to，折线用 points；重复图元用 <repeat items="$state.points">…</repeat>。图形原语 rect(x,y,width,height,rx)、circle(cx,cy,r)、line(x1,y1,x2,y2)、path(d)、label(x,y,text,size,align)，线宽写 stroke-width；图元参数可用完整 $state 路径绑定。',
  'fill/stroke 只能用主题色 text/muted/border/surface/accent/neutral/success/warning/danger/info/none，不写十六进制颜色或 CSS 颜色。label.size 必须为 8–64，不确定时省略 size 用默认字号；label.align 只用 start/middle/end（左/中/右对应 start/middle/end）。显隐写 when="$state.mode" is="short"，布尔值只写 when。输出前逐项复核绘图属性，确保颜色、字号、对齐和数值都符合约定，避免整项图元降级。',
  '算式只用四则、乘方 ^、比较和 ?:，数值函数 round/min/max/clamp/abs/floor/ceil/exp/sqrt/hypot，角度用弧度并可用 sin/cos/tan/atan2，数组用 len/at/gather/join/zip/dot/matvec/scale/softmax/roundEach。',
  '每片最多 120 节点、6 层、60 图点、200 表格行，交互只在当前片段。禁止自定义脚本、样式、网络和工具调用。',
].join('\n')

/** 鼓励程度：只调整模型使用 IUI 的主动程度，不改变语法与渲染能力。 */
export const IUI_ENCOURAGEMENT_LEVELS = Object.freeze(['restrained', 'balanced', 'eager'])
export const IUI_DEFAULT_ENCOURAGEMENT = 'balanced'
const IUI_ENCOURAGEMENT_TEXT = Object.freeze({
  restrained: '克制使用 IUI：能用一两句文字说清时就只用文字；只有用户明确要求，或关键关系确实难以用文字说清时，才给一块最小必要的界面。',
  balanced: '',
  eager: '积极使用 IUI：回答里只要出现可比较的数字、步骤、条件对照、时间范围或空间/流向关系，就主动配一块紧凑的界面，与正文一起呈现，不要等用户点名。',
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
 * 按需指引：构图方法、完整属性细节和完整示例。
 * 仅在 profile 打开「增强视觉构思」（enhancedVisuals）时注入。
 */
export const IUI_VISUAL_GUIDANCE = [
  '复杂问题可以用一个可观察的场景贯穿解释。先确定这个问题有哪些关键关系，哪些关系值得用眼睛比较，哪些适合一句话交代。按用户要的篇幅写。',
  '同一过程里的输入、图形和读数应能互相核对。若用户追问恢复后会怎样，用一条完整时间轴画出故障前、恢复当下和消退后。把恢复当下做成一个能直达的阶段点。一次讲清一条因果链即可。',
  '先选一组可复算的教学假设。积累量按每段的（流入减流出）乘持续时间得到，输入变了也要沿用已经累积的量。让正文、图和读数引用同一个基准。需要现场改变输入时写 accumulate([[起点,净速率],[改速时刻,新速率],[终点,0]], 初始存量)。固定假设时直接写小组已算过的 [时刻,存量] 点，不必额外写公式或控件。',
  '区间图或线性折线可用 scrub="观察时刻" 创建滑杆。用 marks 写 [[4,"条件改变"],[10,"结束"]] 标出阶段。主控件用 bind="$state.time"，其他图用 cursor="$state.time"，图元和读数也读同一时刻。区间图随时刻高亮正在持续的项。已有外部滑杆时，区间图也可只写 bind，点区间就跳到起点。需要连续演示时给 slider 或带 scrub 的图写 play="6"，由读者启动。',
  '构图随问题变化。相对位置或形态重要时用剖面或叠层；对象之间传递、分流或依赖是重点时用带方向的关系图，状态切换保持共同对象和边界。多个数值情况用共享尺度。短标注贴近对象，同一画幅里会变化的标注放到对应 view。只在两种视角各自解释一个疑问时增加第二张图。',
  '同一量的多种情况要共用横、纵坐标，读数也要对齐到同一时刻。折线 series 可写成 [["情况甲",[[0,100],[10,80],[20,68]]],["情况乙",[[0,100],[10,60],[20,42]]]]，最多四条。每条写出名称和至少两个按横坐标顺序排列的点，范围外没有读数。图上比较变化速度时，优先让各条曲线用同一组横坐标。',
  '要切换整组正文、图和读数，用 <views label="对照主题"><view label="第一种情况" caption="变化的解释">…</view><view label="第二种情况">…</view></views>。联动用 bind="$state.名称"，各 view 写不同 value。共用公式写在 views 外；确实随情景更换的公式可写在绑定的各 view 内，使用同名 derive，让图和读数读取当前情景的结果。drawing 的 view 用于切换图层。',
  '只使用约定中的语法和函数。角度统一用弧度计算，显示度数时再乘 180/pi。SVG 的 label.text 可写 $state.n + " 单位"；动态正文先用 derive 拼接整句，再使用 <text text="$state.sentence"/>。算式未知时用少数已验证的离散状态。定义统一的单位与假设，至少把一个题设值代入并核对图与正文是否一致。初值和边界的图元、标签都应留在画布内。一幅静态图足够时就直接呈现。教学示意与实测分开。',
  '把同一个位置写成一份 [x,y] 数据。圆、矩形、标签可用 at="$state.p"，标签用 dx/dy 微调。线段用 from/to，例如 from="$state.p" to="[80,40]"。折线路径用 points=\'[$state.p,[80,40],$state.q]\'。在多条线和不同视图中沿用同一份端点；检查路径确实越过边界再到目标。',
  '成组对象可共用一套图元：<repeat items="$state.points"><circle cx="$data.item.x" cy="30" r="4"/><label x="$data.item.x" y="50" text="$data.item.name"/></repeat>。items 取数组，$data.index 从 0 开始。同一图最多展开 64 个图元。',
  '时间或范围的重叠用 <chart kind="interval" label="共享时间轴" x-unit="分" domain=\'[0,4]\' series=\'[["甲",0,2,"准备"],["乙",1,3,"执行","success"]]\'/>。行格式是 [轨道名, 起点, 终点, 标签, 可选色调]，名称和标签都要有文字。区间色调可省略，或用 neutral/success/warning/danger/info/accent。宿主用起止值画区间，点选可读具体时间。区间图和线性折线都可加阶段 marks、游标 cursor 或时间滑轨 scrub。',
  '对象之间的流向可用 diagram，由宿主布置。先写 <node id="a" label="起点"/> 和 <node id="b" label="下一站"/>，然后写 <edge from="a" to="b" label="作用"/>。可用 lane(label) 分组，node.note 补充短说明，node 和 edge 允许用 when="$state.名称" 显示对应状态。数字关系使用 chart(kind=bar/line/donut)、table、metric，步骤用 steps(step)。row 横向就近、column 纵向。chart.series 和 table.rows 可用数组、完整绑定或纯表达式。table 同时写 columns。state 的 value、segmented 的 options 用合法 JSON，如 <state name="mode" value=\'"short"\'/> 和 options=\'[{"label":"短","value":"short"}]\'。控件 bind="$state.名称"，slider 设 min/max/step，toggle 绑定布尔。button 支持 set/append/pop/reset（bind、value、max 或 min）和用户触发的 copy。',
  'metric 的 value/delta 和 progress 的 value/max 可以写字面量、完整绑定或引用 $state 的算式。图和读数共用一项计算时写 <derive name="result" expr="round($state.input * 100, 1)"/>，读数写 <metric label="读数" value="$state.result"/>。绘图内的坐标、标签文字和颜色可用局部算式，图外 <text> 用字面量或完整绑定。控件绑定 <state> 声明的输入。用两组输入核对图形、读数和正文。',
  '算式使用四则运算、乘方 ^、比较和 ?:，数值函数有 round、min、max、clamp、abs、floor、ceil、exp、sqrt(x)、hypot(x,y)。角度用弧度和常量 pi，支持 sin/cos/tan、asin/acos/atan、atan2(y,x)。数组用 len/at/gather/join/zip/dot/matvec/scale/softmax/roundEach，索引用 at(a,i)。其余需要的值可提前算好填入状态或数据行。',
  '角度改变位置时，用 polar(中心, 半径, 弧度) 或 rotate(已有点, 中心, 弧度) 得到 [x,y]。例如 <derive name="tip" expr="polar($state.center,45,$state.angle*pi/180)"/>，让 line.to、circle.at 或 label.at 读取 $state.tip。polar 的零角朝右，画布上正角顺时针。',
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
      description: 'MiOpIIk IUI syntax, components, examples, and validation rules for interactive charts, tables, diagrams, and local controls.',
      whenToUse: 'When writing or editing an iui fenced block for DSH Web chat.',
      content: IUI_VISUAL_GUIDANCE,
      source: 'bundled',
    })
  })
}
