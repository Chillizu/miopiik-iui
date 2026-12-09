# IUI 表达时机与提示分层（MIO-58）

本文记录提示词如何选择表达方式，以及各项能力的实现和验收依据。

## 1. 提示分两层

`index.js` 的系统提示分两层，构建与测试都在仓库内：

| 层 | 内容 | 注入条件 | 体量 |
| --- | --- | --- | --- |
| 常驻章程 `IUI_CHARTER` | 表达选型、事实与交互核对、最低语法 | 插件启用即注入 | 2,025 字符 |
| 按需指引 `IUI_VISUAL_GUIDANCE` | 构图方法、完整属性细节（repeat/区间图/diagram/表达式/极坐标等）+ 三个完整示例 | profile 打开「增强视觉构思」（`enhancedVisuals`）后注入 | 约 5.4k 字符 |

完整示例单独放在 [examples.js](../examples.js)，由按需层引用；常驻层不携带任何代码围栏。改动前的常驻提示约 4.8k 字符并内嵌两个完整示例，本轮把示例和长语法细节移出默认上下文。

回归测试：[test/iui-prompt.test.js](../test/iui-prompt.test.js)。

- 常驻层体量受预算约束，且不包含 `iui` 围栏示例；
- 关闭「增强视觉构思」时按需层文本为空，开启后等于 `IUI_VISUAL_GUIDANCE`；
- 常驻层引用的元素名与图表种类必须存在于解析器/校验器（不承诺未实现的组件）；
- 示例逐个跑解析与 AST 校验，零降级。

## 2. 启用时机

- 用户只要一句话或纯文字时，直接按要求写。明确要看图或试参数时，给出一块足以回答问题的组件。
- 少量固定事实用小表，短状态可在句内标出。数量对比用柱图，趋势用折线，区间重叠用时间轴，空间结构和流向分别用 `drawing` 和 `diagram`。
- 条件改变后值得对照结果时，让控件联动图、读数和解释。先核准默认值、对照值和边界值，让正文和回退沿用同一组结果。

按问题选择最小有用表达和按需查看图表数据的设计，参考 [ChatGPT visualizations](https://learn.chatgpt.com/docs/visualizations) 与 [ChatGPT 数据分析](https://help.openai.com/en/articles/9213685-extracting-insights-with-chatgpt-data-analysis)。

## 3. 仓库真实能力核对

以下能力按源码与测试核对，不以文档措辞为准：

| 能力 | 真实支持 | 边界/证据 |
| --- | --- | --- |
| Markdown 混排 | 正文与 `iui` 围栏共用一条流；行内 `badge`/`icon`/`code`、站内锚点链接 | `shared/markdown-segments.js` 切分，`shared/inline-tokens.js` 统一词法/映射；DOM 级嫁接保留加粗/复制 |
| 表格 | `table`，列描述 + 二维数组/对象行/表达式，`filter` 本地过滤 | `tableMatrix`；最多 200 行；绑定行不出现 `[object Object]` |
| 图表 | `chart kind=bar/line/donut/interval`；折线最多 4 条、可带 `marks`/`cursor`/`scrub`/`play`；区间图最多 8 轨/60 区间 | 「查看数据」使用图形采用的数值和单位，随绑定同步更新。占比数据失效时保留原始数值 |
| 绘图 | `rect`/`circle`/`line`/`path`/`label`，`at`/`from`/`to`/`points`，主题色，`view` 图层切换，`repeat` | 最多 64 图元/视图，6 个视图；不支持任意 SVG/CSS/十六进制色 |
| 关系图 | `diagram` + `node`/`edge`/`lane`，实线/虚线，`when` 条件显隐 | 最多 6 列/24 节点/24 连线；布局由宿主决定，不支持手工坐标 |
| 步骤 | `steps` + `step`（标题、说明、色调） | 只接受 `step` 子节点 |
| 局部视图/公式 | `state`、`derive`、`views` 内同名派生、绑定的图表/表格/读数，表达式白名单 | 只在当前消息内重算，不产生模型回合、不联网 |
| 键盘/触屏 | 控件可见焦点环、`pointer:coarse` 放大触控目标、强制色彩兜底 | 既有无障碍/触摸回归；没有拖拽手势或自定义快捷键 |
| 用户触发复制 | `button action="copy"`，用户点击后写剪贴板并显示状态 | 只由用户触发，不自动复制、不自动提交 |
| 静态 HTML 沙箱 | `html` 围栏只读嵌入，无脚本、无网络、高度提示 | 独立通道，不属于 `iui` 提示；不是可交互应用容器 |
| 限制 | 120 节点 / 6 层 / 60 图点 / 200 表格行 / 16KB 状态 | 超限局部降级，根节点回退 `fallback` |

不支持（提示中也不承诺）：表单提交/决定、网络请求或实时数据、自定义脚本/样式、任意图表类型、拖拽交互、从组件内调用工具。

[自然表达样本测试](../test/iui-natural-fixtures.test.js) 检查解析、AST 和文字回退的形式，并逐项核对固定时刻样本中的结论。[固定时刻验收记录](FIXED-MOMENTS-ACCEPTANCE.md) 包含 Chromium 回放结果。

## 4. 行内 token 的三条路径

同一段 `{{badge:…}}` / `{{icon:…}}` / `{{code:…}}` 文本由三条路径消费，必须给出同样的文字、aria 和视觉：

| 路径 | 入口 | 说明 |
| --- | --- | --- |
| AST | `splitTrustedMarkdown` → `readInlineToken` | 切分器只做切分，节点形状由共享模块决定 |
| DOM | `graftTrustedInline` → `renderInlineDom` → `describeInlineToken` | 原生 Markdown 定稿后在文本节点原位替换 |
| JSX | `renderInlinePrimitive` → `describeInlineNode` | `iui` 块内行内组件（paragraph/text 子节点） |

- `scanInlineTokens` 负责词法扫描。图标名和 badge 色调沿用 `shared/iui-ast.js` 的清单和历史语义。
- 未知 kind、空 payload、超长或跨行 token 保持字面文本；未知图标回落 dot 字形但保留名字；`info`/`accent` 只属于 AST 语义色，不从 token 语法进入。
- 测试：`test/inline-tokens.test.js`（词法/历史语义/映射）与 `test/browser/inline-tokens.browser.test.js`（真实 Chromium 中 JSX 与 DOM 的文字、aria、样式逐项对照；bundle 由 `build()` 现场生成，不依赖仓库里的 `client.js`）。

## 5. 默认提示的生成复测

隔离 DSH 中使用 DeepSeek V4.1 Flash，每题调用一次，增强视觉构思关闭。HTTP 304 按要求用一句话作答。影长题主动生成了可调角度的示意，30°、45°、60° 的结果约为 1.73、1.00、0.58 米。固定时刻题使用小表，14:40 恰好赶上，14:41 赶不上。两份组件都通过解析和 AST 校验。固定时刻题的正文使用了兼容的裸 `<ui>` 写法。
