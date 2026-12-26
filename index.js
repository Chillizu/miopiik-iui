/**
 * MiOpIIk IUI for DeepSeek Harness — independent, zero-tool presentation plugin.
 * The host supplies the output convention; rendering is entirely client-side.
 */
// 保留公开导出供文档、测试与离线回放使用。模型的三个入口都不引用样本。
export { IUI_PROMPT_EXAMPLES } from './examples.js'

// 审美引导与语法分别维护。具体的字号、颜色和控件由渲染层接手。
export const IUI_STYLE_HINT = '延续 DSH 的气质，让内容本身的关系决定构图。疏密和留白能突出什么？作品本身可以有自己的个性。'

const READING_FLOW = [
  `Markdown 文字和嵌入图形共用一条阅读流，由你按内容判断，无需用户点名 IUI。用户明确只要纯文字时遵从。无需介绍格式，不复述组件里的内容。`,
  `读者会在哪里回头找，在哪里得靠想象把关系拼起来？行内标记和独立图文都可以随文穿插，顺着读就懂的地方保持文字。`,
  `动手之前该看到什么，什么留到操作后？区分示意、实测与未知。操作只改当前片段，不代表确认、发消息或修改项目。前一轮的排版没有约束力。`,
  IUI_STYLE_HINT,
].join('\n')

/** IUI has one authoring surface. Legacy documents are still readable in the client. */
export const IUI_CHARTER = [
  READING_FLOW,
  'Markdown 正文仅这五种行内标签可用，无需围栏。mi-tag 可选 shape="pill" 胶囊或 box 描边，mark 高亮，mi-number 数字，mi-icon 用 name="clock" 或 check/alert/info/calendar/star，进度条 mi-meter 用 value 百分数 0–100，自带读数。可选 tone="success" 或 warn/danger/blue/purple。只包短词，写结束标签。源码才加反引号。',
  'mi-slider、mi-value、span、style 等其他 HTML 仅在 Markdown 的 html 围栏内生效，首行三个反引号紧接 html，末行三个反引号。自包含 HTML、局部 CSS 与内联 SVG，不限块数。源码用 text 围栏。展示无需查源码、运行命令或写文件。禁止脚本、事件属性、联网、跳转和提交。',
  'DSH 已提供正文、表格、控件和深浅色，跟随用户的字号和主题。滑杆、按钮自带反馈。CSS 可用 --mi-text、--mi-muted、--mi-accent、--mi-on-accent、--mi-border、--mi-bg 和 .mi-primary。兼顾 320px 窄屏换行。',
  '控件与读数放在同一 html 围栏。input、select 用 name 绑定状态，初值和范围用原生属性。range、number 和数值选项为数字，checkbox 是布尔。也可用 mi-slider，属性 name、label、min、max、step、value。button 的 type=reset 恢复本片初值。mi- 标签都写结束标签。',
  'mi-calc 的 name 和 expr 声明派生量，mi-value 的 expr 显示结果，mi-if 布尔表达式控制显隐。用 $state.名称 读取，支持四则、比较、条件表达式、round、abs、clamp、min、max、hypot、sqrt、sin、cos、pi。SVG 用 viewBox，circle 上用 mi-drag 命名拖动点，cx、cy 是起点，at($state.点名, 下标) 用 0、1 取横纵坐标。动态表达式写入 mi-x、mi-y、mi-cx、mi-cy、mi-r、mi-rx、mi-ry、mi-width、mi-height、mi-x1、mi-y1、mi-x2、mi-y2。',
  'mi-chart 的 kind 取 bar/line/donut/interval，series 用 JSON 数组，数据点用数值或标签与数值的二元组。以上不调用技能。仅需查高级图表属性、mi-table、mi-diagram 或额外函数时用 miopiik-iui-syntax。',
  '有多个方案或条件分支时，如何看清权衡？按最新信息核对单位、默认值、对照值和边界值。正文、图、读数和文字回退用同一组结果。操作以后，标题里的数字还对吗？',
].join('\n')

/** 鼓励程度：只调整模型使用 IUI 的主动程度，不改变语法与渲染能力。 */
export const IUI_ENCOURAGEMENT_LEVELS = Object.freeze(['restrained', 'balanced', 'eager'])
export const IUI_DEFAULT_ENCOURAGEMENT = 'balanced'
const IUI_ENCOURAGEMENT_TEXT = Object.freeze({
  restrained: '克制使用 IUI。用户明确要求时满足，否则只在确实能帮到读者时使用。',
  balanced: '',
  eager: '积极寻找适合 IUI 的表达机会。对方此刻想得到什么回应？哪些前提是你自己假设的？不要为了提高出块率、组件数量或形式多样性而添加没有信息增益的界面。',
})

export function iuiCharter(level = IUI_DEFAULT_ENCOURAGEMENT) {
  const guidance = Object.hasOwn(IUI_ENCOURAGEMENT_TEXT, level) ? IUI_ENCOURAGEMENT_TEXT[level] : ''
  return guidance === '' ? IUI_CHARTER : guidance + '\n' + IUI_CHARTER
}

// “增强视觉构思”只拓展思考角度。语法细节由单独的按需技能提供。
export const IUI_VISUAL_GUIDANCE = '再从读者的视角看一遍。哪里值得多停一会儿，哪里可以轻轻带过？色彩和细节各自传递着什么？若有互动，怎样的变化能让人自己发现其中的道理？'

export const IUI_SYNTAX_REFERENCE = [
  '同一 html 围栏内的可选扩展。原生 HTML、CSS、SVG 仍可自由组合。各片独立，不能执行脚本、联网或提交。mi- 元素写完整结束标签。JSON 属性外用单引号，内部用双引号。表达式中的 <、>、& 可转义。名称用英文字母开头，后续可含数字、下划线。',
  'input 的 text 和 search 提供文本，单选组 radio 共享 name，选中值取 value。',
  'mi-chart 的 series 接受 JSON、数组表达式或状态引用。kind 取 bar/line/donut/interval。line 可写 x-scale 为 linear，数据点为横纵坐标二元组，横坐标升序，单位用 x-unit、y-unit。interval 的每项依次是泳道名、开始、结束、标签，可加色调，可用 domain 给数值范围。线性折线和区间可用 cursor 指定游标，或用 scrub 给可拖游标命名标签，配 marks 时间与标签二元组列表，play 为播放秒数 0.5–60。scrub 配 name、value 可输出游标状态与初值。',
  '原生 table 适合静态内容。mi-table 用 columns 标题数组、rows 二维数组，均可引用状态。filter 接受文本状态引用。mi-diagram 里用 mi-lane 分列，列内用 mi-node，连线 mi-edge 与列平级。列写 label，节点写 id、label，可附 note。连线写 from、to 引用节点 id，可加 label。',
  '表达式支持四则、乘方 ^、比较、&&、||、! 和 ?:。数值函数 round、min、max、clamp、abs、floor、ceil、exp、sqrt、hypot。角度用弧度和 pi，可用 sin/cos/tan/asin/acos/atan/atan2，polar 取中心、半径、弧度，rotate 取点、中心、弧度。数组函数 len、at、gather、join、zip、dot、matvec、scale、softmax、roundEach、accumulate。',
  '单片最多 120 个扩展与命名控件、64 个派生量、16KB 状态。单表 12 列 200 行，单图 60 个点，关系图 6 列、24 个节点、24 条连线。原生静态 HTML 不计入扩展数量。',
].join('\n')

// Match DSH's Standard Schema and settings wire format without a runtime dependency.
const VOLATILE_WRITE = Symbol.for('cosmokit.volatile.write')
function profileField(uid, type, defaultValue) {
  return Object.freeze({
    uid, type,
    meta: { default: defaultValue, volatile: true },
    toJSON() { return { uid, refs: { [uid]: { type, meta: { ...this.meta } } } } },
  })
}

const fields = Object.freeze({
  enhancedVisuals: profileField(2, 'boolean', false),
  encouragement: profileField(3, 'string', IUI_DEFAULT_ENCOURAGEMENT),
  // Retired uid 4 (htmlFirst) stays unused so old profiles cannot select a second grammar.
})

function volatileValue(value) {
  return Object.freeze({
    get: () => value,
    [VOLATILE_WRITE](next) { value = next },
  })
}

function validateConfig(raw) {
  const config = raw ?? {}
  if (typeof config !== 'object' || Array.isArray(config)) return { issues: [{ message: 'Expected an object' }] }
  const result = { ...config }
  delete result.htmlFirst
  for (const [key, field] of Object.entries(fields)) {
    const value = config[key] === undefined ? field.meta.default : config[key]
    if (field.type === 'boolean' && typeof value !== 'boolean') {
      return { issues: [{ message: 'Expected a boolean', path: [key] }] }
    }
    if (key === 'encouragement' && !IUI_ENCOURAGEMENT_LEVELS.includes(value)) {
      return { issues: [{ message: 'Expected restrained, balanced, or eager', path: [key] }] }
    }
    result[key] = volatileValue(value)
  }
  return { value: result }
}

function readSetting(value) {
  return typeof value?.get === 'function' ? value.get() : value
}

export const Config = Object.assign((raw) => {
  const checked = validateConfig(raw)
  if (checked.issues !== undefined) throw new TypeError(checked.issues[0].message)
  return checked.value
}, {
  uid: 1,
  type: 'object',
  meta: { default: {} },
  dict: fields,
  '~standard': { version: 1, vendor: 'schemastery', validate: validateConfig },
  toJSON() {
    const dict = {}
    const refs = {}
    for (const [key, field] of Object.entries(fields)) {
      dict[key] = field.uid
      Object.assign(refs, field.toJSON().refs)
    }
    refs[this.uid] = { type: this.type, meta: structuredClone(this.meta), dict }
    return { uid: this.uid, refs }
  },
})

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
      description: 'Reference for mi-table, mi-diagram, chart scrubbing and advanced array functions in HTML.',
      whenToUse: 'Only for missing advanced attributes or functions. Skip for ordinary HTML, CSS, SVG, calculations, dragging and basic controls.',
      content: IUI_SYNTAX_REFERENCE,
      source: 'bundled',
    })
  })
}
