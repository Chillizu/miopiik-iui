# MiOpIIk IUI

<img src="icon.svg" width="96" alt="MiOpIIk IUI icon">

[English](README.md) | **简体中文**

> **Version 0.3.0 — 正式版。**
> 可通过 [npm](https://www.npmjs.com/package/miopiik-iui/v/0.3.0) 或 [GitHub Releases](https://github.com/Chillizu/miopiik-iui/releases/tag/v0.3.0) 单独安装。聊天内联渲染依赖对 `@deepseek-ai/dsh-client-ui-chat` 的**非官方、版本耦合补丁**。详见[发布状态](#发布状态)。

MiOpIIk IUI 是 DeepSeek Harness（DSH）Web 的纯表现层插件。模型输出包含受信行内 token 与受控 `iui` 围栏的普通 Markdown，浏览器将其渲染为声明式界面组件。本插件不依赖 MiOpIIk 的 Mind/Ink/Operator Agent，不维护账本，也不注册模型工具。

消息正文、思考折叠、图片、历史记录、流式输出、复制与无障碍结构仍由 DSH 原生聊天组件负责。

- 行内 token：`{{badge:success:通过}}`、`{{icon:check}}`、`{{code:npm test}}`
- `iui` 围栏：支持 `miopiik-ml` 标签语法或经校验的 `iui/1` JSON AST
- 受控声明式组件白名单、本地 `$state` 状态绑定与浏览器内交互控件（`segmented`/`toggle`/`slider`/`input`，配合 `when`/`is` 显隐与表格 `filter`）
- 旧 `ink-view` Widget JSON 的只读兼容回放，历史会话零迁移
- DSH 原生插件页单面承载全部可调项与状态：浏览器本地渲染开关、实时预览、状态行与可复制示例

模型仅能输出白名单内的声明式标签与结构化数据；任意 HTML、JavaScript、CSS、网络请求、工具调用与模型回合触发均在解析和校验层被拦截。

## 发布状态

**0.3.0** 让区间图、折线、示意图和读数可以沿同一个时间状态联动。绘图可复用计算点，切换时会处理重叠标注。滑块采用内嵌圆形手柄，开关更紧凑，预设控件统一沿用宿主主题。见[发布说明](docs/RELEASE-NOTES.md)、[自然问法验收](docs/EXPRESSION-ACCEPTANCE.md)和[程序与绘图示例](docs/PROGRAMMABLE-IUI.md)。

已知限制：

- **非官方、版本耦合的宿主补丁。** 聊天内联渲染依赖本地 `@deepseek-ai/dsh-client-ui-chat` fork。支持的构建版本及验收范围见[支持矩阵](docs/SUPPORT-MATRIX.md)。未挂载 fork 时，聊天里的 `iui` 围栏按普通代码块显示，插件页预览仍可使用。

原先同列的两项已在 `0.1.0-rc.12` 解除：**跨 token Markdown 有损**改为 DOM 级嫁接（原生 Markdown 先渲染整段，再把行内 token 原位替换——加粗/斜体、选中复制与朗读顺序跨 token 保留），**流式非增量**改为围栏级增量（`iui` 围栏开启后逐段成形、闭合定稿、无入场动画）。残余差异见 [docs/SUPPORT-MATRIX.md](docs/SUPPORT-MATRIX.md)。

v1 候选门禁清单见 [docs/IUI-V1-RELEASE-CANDIDATE.md](docs/IUI-V1-RELEASE-CANDIDATE.md)，各版本 blocker 记录见 [docs/RELEASE-NOTES.md](docs/RELEASE-NOTES.md)。

## 与 MiOpIIk Agent 的对比

MiOpIIk 拆分为两个独立仓库，可同装或单装，互不依赖。

| | **MiOpIIk IUI**（本仓库） | **MiOpIIk Agent** |
|---|---|---|
| 包 | [`miopiik-iui` 0.3.0](https://www.npmjs.com/package/miopiik-iui/v/0.3.0) | [`miopiik-dsh` 0.2.0](https://www.npmjs.com/package/miopiik-dsh/v/0.2.0) |
| 层次 | 纯表现层：浏览器侧的受信 Markdown 片段 | host 侧：记忆、治理、后台执行 |
| 主要面 | 行内 token、`iui` 围栏、声明式组件、本地状态 | `ink_*` 工具面、收件箱/事实/开环/鱼骨账本、Operator 派发 |
| 状态 | 浏览器 `localStorage` 中的单个渲染偏好 | 工作区 `.dsh/miopiik/` 下的 append-only JSONL 账本 |
| 模型工具 | 无 | 14 个（Mind 12 个 + Operator 2 个） |
| Web 界面 | DSH 原生聊天消息中的内联图形 | 鱼骨、所见、流水三个会话视图，以及右栏和插件设置 |
| 安装条件 | DSH Web profile；聊天内联渲染需实验性 chat 包补丁 | DSH Web profile |
| 仓库 | https://github.com/Chillizu/miopiik-iui | <https://github.com/Chillizu/miopiik> |

### 仓库拆分说明

本仓库通过 `git subtree split -P miopiik-iui` 从原 MiOpIIk monorepo 提取，保留 13 个 IUI 提交历史。Agent 包位于独立仓库 <https://github.com/Chillizu/miopiik>。拆分前旧仓库中的 `miopiik-iui-v...` Release 及其下载链接继续有效。历史会话数据零迁移、不改写：旧 `ink-view` 内容在渲染时由只读 adapter 映射回放（见[旧协议回放](#旧-ink-view-协议回放)）。迁移溯源见 [docs/MIGRATION.md](docs/MIGRATION.md)。

## 架构

![MiOpIIk IUI 声明式渲染管线](docs/images/iui-pipeline.svg)

```text
模型输出（普通 Markdown）
  |
  |  shared/markdown-segments.js   切出 iui / ink-view 围栏与行内 token；
  |                                其他代码围栏、行内代码原样保留
  v
  L-- shared/miopiik-ml.js         iui 围栏里的 miopiik-ml -> 原始 AST 文档
  |   （或 iui/1 JSON 围栏）       JSON AST 保留作调试/兼容入口
  v
  shared/iui-ast.js                validateAst()：组件白名单、属性、
  |                                绑定路径、预算、安全链接、局部降级
  v
  renderer.js                      React 组件注册表；主题 token、内联 SVG
  |
  v
浏览器                            只有本地 React 状态；无网络、无模型往返
```

文件与职责：

| 文件 | 作用 |
|---|---|
| [index.js](index.js) | host 入口。注册 IUI 输出约定和可选的视觉构思指引，不注册工具。 |
| [shared/markdown-segments.js](shared/markdown-segments.js) | 无状态切分器：切分围栏块与行内 token；模型漏写围栏时兼容识别行首顶层 `<ui>...</ui>`。 |
| [shared/inline-tokens.js](shared/inline-tokens.js) | 行内 token 的唯一词法与映射入口：AST、DOM 嫁接与 JSX 共用同一份图标/样式映射，保留历史 token 语义与未知 token 的惰性边界。 |
| [shared/miopiik-ml.js](shared/miopiik-ml.js) | `miopiik-ml` 标签语法解析器，产出待校验的 AST 文档。 |
| [shared/iui-ast.js](shared/iui-ast.js) | `iui/1` 校验器：`REGISTRY` 白名单、`LIMITS` 预算、绑定路径解析、表格/图表归一与局部降级。 |
| [shared/legacy-widgets.js](shared/legacy-widgets.js) | 只读适配器，将已退役的七 Widget `ink-view` JSON 映射为 `iui/1` AST。 |
| [renderer.js](renderer.js) | 校验后 AST 的 React 渲染器与行内原语，打包进 `client.js`。 |
| [settings.js](settings.js) | 唯一 DSH 界面入口（`plugins.bundle.config`，key `miopiik-iui`）：渲染开关、实时预览、状态行与可复制示例。 |
| [client.js](client.js) | 生成的浏览器 bundle；通过 `node tools/build.mjs` 重新生成。 |
| [cordis.patch.yml](cordis.patch.yml) | 供 DSH profile 加载插件的 bundle patch。 |

### 宿主侧补丁

由于当前 DSH 尚未提供官方 Markdown 嵌入扩展点，仓库提供确定性的补丁生成脚本来挂载聊天内渲染钩子：

1. [tools/fork-chat-embeds.mjs](tools/fork-chat-embeds.mjs) 将已安装的 `@deepseek-ai/dsh-client-ui-chat` 复制到 `upstream/dsh-client-ui-chat-embeds/`（生成物，已 gitignore），并在 `AssistantMarkdown` 的 `case "text"` 分支插入一处受控挂钩。
2. 脚本校验生成的 JavaScript，并将 fork 的 `node_modules` 软链到 DSH 依赖树。[补丁记录](patches/chat-markdown-embeds.patch)记录 `0.2.3-alpha.4` 的定位锚点和替换内容。用 `MIOPIIK_FORK_PATCH` 可另存其他受支持版本的记录。
3. 原生 `AssistantMarkdown`、`ReasoningRow`（折叠、摘要、流式、无障碍）、图片、附件、复制与回放保持原样；仅匹配受信标记的文本片段交由插件渲染。
4. 挂钩采用 fail-closed 策略：当插件注册表未加载、浏览器偏好关闭或渲染抛错时，片段回退为原生 Markdown 或纯文本兜底。挂钩同时设置 `globalThis.__miopiikMarkdownEmbedsHost = true`，供设置页检测补丁状态。

该补丁属于**非官方、版本耦合的实验性方案**。生成器会校验构建版本和源码结构。升级 DSH 后请重新生成，并按[实际 DSH 版本的挂载方式](docs/UPSTREAM-MARKDOWN-EMBED.md#54-挂载与回滚命令)启用。

## 可以写什么

### 行内 token

可在普通段落中使用以下三种行内 token：

| token | 含义 |
|---|---|
| `{{badge:success:通过}}` | 语义徽章，tone 支持 `neutral`、`success`、`warning`、`danger`，后接文本；省略 tone（如 `{{badge:草稿}}`）时默认为 `neutral`。 |
| `{{icon:check}}` | 内置图标：`check`、`alert`、`dot`、`arrow-right`、`spark`、`chart`、`layers`、`shield`、`clock`、`inbox`、`info`；未知名称降级为 `dot`。 |
| `{{code:npm test}}` | 行内等宽代码文本，按字面原样显示。 |

payload 长度上限为 120 字符，不含花括号或换行。其他代码围栏内的文本不会被切分；单反引号行内代码中的 token 仍会被匹配（见[局限](#局限)）。

### `iui` 围栏

代码块围栏语言标识写为 `iui`，支持两种内容格式：

- **`miopiik-ml`**（首选）：小型类 XML 标签语法，先编译为 AST，再进入 `validateAst` 校验。
- **`iui/1` JSON AST**：包含 `root` 节点的 JSON 对象，供调试与兼容使用，经同一套校验器校验。

另有第三条围栏通道承载完整静态 HTML 文档：**`html` 围栏**渲染为**无脚本沙箱 iframe**（`sandbox="allow-same-origin"`、**绝不含 `allow-scripts`**，另注入 CSP `default-src 'none'`）——文档的 CSS/SVG 排版全量呈现，JavaScript 一行不执行、零网络、≤256KB；高度按文档内容自动收紧（120–1600，超出内部滚动），`<!-- height: 480 -->` 只作首次绘制高度，尺寸不可拖拽。渲染时从宿主采样设计令牌注入预设样式，并预置 `mi-card` / `mi-row` / `mi-grid` / `mi-metric` / `mi-badge` / `mi-callout` / `mi-progress` / `mi-divider` 等组件类与 `data-tone=success|warn|danger|brand`——文档天然与 DSH 本体同风格，文档自带 `<style>` 仍可覆盖预设。「模型输出永不执行」的规则不变，只是由浏览器引擎在文档级强制执行。

`miopiik-ml` 使用标签表示组件、属性表示 props、JSON 字面量表示结构化数据、`$state.*` 表示本地状态绑定：

```iui
<ui title="周活跃" fallback="周一 12，周二 19">
  <state name="range" value='{"total":"31"}'/>
  <column gap="md">
    <metric label="累计" value="$state.range.total" unit="次"/>
    <chart kind="line" series='[["周一",12],["周二",19]]' source="演示数据"/>
  </column>
</ui>
```

语法规则：

- 根标签为 `<ui>`，`title` 与 `fallback` 可选；整块校验失败时显示 `fallback` 文本。
- `<state>` 支持 `<state name="range" value='{"...":...}'/>` 或 JSON 正文 `<state>{"range":{...}}</state>`。
- 属性值支持引号字符串、JSON 字面量（`options='[...]'`、`rows='[...]'`）、数字、布尔值及 `$state.*` 绑定路径。
- `gap` 支持 `none`、`xs`、`sm`、`md`、`lg`、`xl` 或数字。`chart` 支持 `kind="bar"`、`kind="line"`、`kind="donut"` 和 `kind="interval"`。旧写法 `type`/`data` 会自动归一为 `kind`/`series`。
- 当模型漏写代码围栏时，行首顶层 `<ui>...</ui>` 也可被容错识别。

### 组件清单

| 组件 | ML 标签 | 说明 |
|---|---|---|
| 根 | `ui` | 包裹单个块；支持 `title`、`fallback`。 |
| 状态声明 | `state` | 声明本地初始状态；不生成 DOM 节点。 |
| 文本 | `text` | 纯文本节点。 |
| 段落 | `p`、`paragraph` | 仅包含行内原语：`text`、`badge`、`icon`、`emphasis`、`code`、`link`。 |
| 徽章 | `badge` | `text`、`tone`（`neutral`、`success`、`warning`、`danger`、`info`、`accent`），行内与块级通用。 |
| 图标 | `icon` | 置于 `p`/`paragraph` 内或作为 `empty.icon`；支持 `name`、`label`。 |
| 强调 | `b`、`emphasis` | 置于 `p`/`paragraph` 内；支持 `text`、`strong`。 |
| 代码 | `code` | 置于 `p`/`paragraph` 内；支持 `text`，行内等宽显示。 |
| 链接 | `a`、`link` | 置于 `p`/`paragraph` 内；支持 `text`、`href`（仅限 `https://...`、站内 `/...` 或 `#anchor`）。 |
| 行/列 | `row`、`column` | 布局容器；支持 `gap`、`align`。非自适应的 row 在宽屏保留声明的子项列数，单列轨道窄于 150px 时折叠为更少的列。 |
| 网格 | `grid` | 支持 `columns`（1-6）、`gap`、`align`。宽容器保留声明列数；单列轨道窄于 150px 时按最小列宽折叠，而不是整体横向溢出。 |
| 卡片 | `card` | 容器；支持 `title`、`subtitle`、`gap`、`span`、`align`。窄容器下 `span` > 1 的卡片铺满整行，不产生隐式列。 |
| 分隔 | `divider` | 可选 `label`。 |
| 指标 | `metric` | 支持 `label`、`value`、`unit`、`delta`、`caption`/`note`、`tone`；值可绑定 `$state`。`delta` 默认中性、不按符号猜好坏；只有显式 `tone` 才表达业务语义（success = 良好、warning = 需注意、danger = 异常、info/accent = 提示），颜色与读屏文本都取自它——因此 `-8.1%` 可以是改善，`+5%` 可以是恶化。 |
| 表格 | `table` | `columns`（1-12 个字符串或 `{key,label}` 描述符）、`rows`（最多 200 行数组或对象）、`caption`、`filter`（绑定 `$state.*`，浏览器内本地过滤）。保留 `table`/`thead`/`tbody`/`th scope` 语义；列放不下时在自己的可聚焦容器里横向滚动，方向键（及 Home/End）可滚动，只有真实测量到溢出后才显示提示与边缘阴影。 |
| 图表 | `chart` | `kind`（`bar`、`line`、`donut` 或 `interval`）、`series`（数据数组或 `$state` 绑定）、`source`。柱图使用真实零基线：正值向上、负值向下，数值先按幅度归一化，巨大有限数不会撑破几何。环图要求非负数值且合计为正；否则显示明确提示并保留每个原始数字，不画环、不给假百分比。每张图都带默认收起的「查看数据」语义表格，与图形同源。 |
| 进度 | `progress` | `value` >= 0（数字或 `$state` 绑定）、`max` > 0、`label`、`tone`。 |
| 提示条 | `callout` | `tone`、`title`、`text`；可含子节点。 |
| 空状态 | `empty` | `text`/`title`/`description`、`icon`。 |
| 分段控件 | `segmented` | 本地单选控件；`bind`（必须为 `$state.*`）、1-6 个 `options`、`label`。 |
| 开关 | `toggle` | 本地布尔控件，写入 `$state.*`；支持 `bind`、`label`。 |
| 滑杆 | `slider` | 本地数值控件，写入 `$state.*`；支持 `bind`、`min`、`max`、`step`（正数）、`unit`、`label`。 |
| 输入框 | `input` | 本地文本控件，写入 `$state.*`（受单节点文本预算约束）；支持 `bind`、`placeholder`、`label`。 |
| 步骤 | `steps` | 有序过程清单；仅接受 `step` 子节点。 |
| 步骤项 | `step` | `title`（必填）、`note`、`tone`（共用六色 tone 枚举）。 |
| 泳道图 | `diagram` | 支持 `title` 与 `source`。窄容器内可以在图中横向滚动。泳道 ≤6 列、节点 ≤24、连线 ≤24。 |
| 泳道列 | `lane` | 一列包含 1–8 个节点。写在泳道内的连线也可以连接整张图的节点。 |
| 图节点 | `node` | `id`（必填、图内唯一、安全标识符）、`label`（必填）、`tone`、`note`；也可直接写在 `diagram` 里（汇成首列）。 |
| 图连线 | `edge` | `from`/`to`（节点 id）、`label`、`kind`（默认 `solid` / `dashed`）。未知引用只降级该边；纯文本行按注释渲染。 |
| 视图切换 | `views` | 包含 2–6 个 `view`，可在其中组合正文、图形和指标。每项有 `label` 和可选 `caption`。可通过 `bind="$state.*"` 联动其它控件，绑定时各项需有不同的标量 `value`。 |
| 数值折线横轴 | `chart kind="line" x-scale="linear"` | `series` 为按横坐标排序的 `[x,y]` 数值点列。`x-unit` 标注横轴单位，`cursor="$state.time"` 标记当前横坐标。`accumulate([[时间,净速率], …], 初值)` 生成非负存量曲线，最后一点指定结束时间。`sample(series, time)` 从同一曲线读取当前值。 |
| 探索曲线 | `chart kind="line" scrub="经过时间" x-unit="秒" y-unit="升"` | 从数值 `series` 生成滑杆与插值读数，游标从第一个点起步。需要和其他组件共享位置时，另用 `slider` 配合 `cursor="$state.time"`。 |
| 同轴对照 | `chart kind="line" scrub="经过时间"` | `series='[["甲",[[0,12],[10,7]]],["乙",[[0,12],[10,4]]]]'` 让曲线共用坐标。一个游标读取同一时刻的各条曲线，数据覆盖范围外留空。最多四条曲线，合计 60 个点。 |
| 联动时间轴 | `chart kind="line" scrub="经过时间" bind="$state.time"` | 用数值初始化 `time`，其他图表通过 `cursor="$state.time"` 跟随。`marks='[[4,"停止供电"],[10,"冷却完成"]]'` 标注最多六个按时刻排序的事件，带滑杆的折线图可以用按钮直达。 |
| 区间对照 | `chart kind="interval" x-unit="分"` | `series='[["甲",0,2,"准备"],["乙",1,3,"执行","success"]]'` 在同一条轴上呈现各组区间。`domain='[0,4]'` 提供共同的基准范围，数据超出时轴随之扩展。点选区间可读完整标签及起止数值。 |

任何组件都可写 `when="$state.*"`（可配 `is="值"` 做等值切换），按本地状态控制自身显隐。组件白名单由 [shared/iui-ast.js](shared/iui-ast.js) 的 `REGISTRY` 强制执行，未知标签会局部降级。

响应式折叠完全由 CSS 完成：IUI 输出根是 `container-type: inline-size` 的查询容器，栅格通过 `--iui-grid-cols`/`--iui-grid-gap`（并以 `data-iui-grid-cols` 兜底）发布声明列数，不再写内联列模板。因此同一份 AST 适配所有宽度：多列 row/grid 在宽容器保留声明列数，单列轨道窄于 150px 时折叠；跨列卡片退化为整行；表格保留原生 `table` 语义，并在自己的、可聚焦且可键盘滚动的容器里横向滚动。

### 本地状态与绑定

控件写入本地 `$state`，组件通过 `$state.a.b` 等点号路径读取。受限表达式用于 `derive`、图表和表格数据、显隐，以及绘图坐标和标签。支持四则、比较与固定的函数集合，其中 `sin`、`cos` 使用弧度，也可使用 `exp`。交互在浏览器内重算当前消息，无需发起模型请求。`$data` 保留给未来的只读输入，目前解析为空缺。

### 旧 `ink-view` 协议回放

旧 `ink-view` 七 Widget 协议（`dataset`、`graph`、`timeline`、`text`、`choice`、`media`、`layout`）已退役。历史会话数据零迁移：渲染前由 `shared/legacy-widgets.js` 将 fenced `ink-view` JSON 只读映射为 `iui/1` AST 回放。无法映射的 spec 显示固定中性提示（`这段旧版内容无法完整显示。`），完整原始 spec 保留在默认收起的「查看原始内容」披露中；旧 spec 的 `fallback` 字段不作为读者摘要显示，`choice` 动作仅显示为静态选项文本，且不写回会话或账本。旧协议的设计历史归档于 [docs/EXTRA-UI.md](docs/EXTRA-UI.md)。

### 插件页

插件只注册一个 DSH 界面入口：**插件 → 已安装 → MiOpIIk IUI**（`plugins.bundle.config`）。用户能调整和想看的都在这一页——不注册设置页页签，不写小作文：

- **渲染开关**：浏览器本地「在聊天中显示 IUI」偏好（存 `localStorage`，切换后刷新页面让历史消息重渲）。
- **增强视觉构思**：默认关闭。开启后为当前 profile 追加按需提示——构图方法、完整语法细节与示例，帮助模型选择构图、组织视图，并检查控件、图形和读数的联动。
- **实时预览**：真实渲染器 + 演示数据；切换只改本地状态。
- **状态行**：插件版本、宿主补丁状态（已加载 / 未检测到）、渲染器连接。
- **可复制示例**：可直接粘贴测试的 Markdown 片段。

### 校验、预算与错误隔离

`validateAst` 集中执行结构校验与资源限制：

- 组件白名单校验与各类型属性归一化。
- 资源预算：最多 120 个节点、深度 6、图表 60 个点、segmented 6 个选项、单文本节点 2000 字符、state/table 载荷 16384 字节、表格 200 行、12 列。
- 拒绝绑定路径、状态对象与表格列中的原型污染属性名（`__proto__`、`constructor`、`prototype`）。
- 根节点非法、超深或节点数超限时整块拒绝（fail-closed）：受信纯文本 `fallback` 摘要以 `role="status"` 展示，完整原始围栏文本放进默认收起的「查看原始内容」披露（`<details data-iui-raw="1">`）。完整原文只在首次展开时挂载，作为只读、可选中/复制的纯文本提供（`复制原文` 走 `navigator.clipboard`，不可用时明确提示），绝不执行、不二次解析；流式阶段不出现原文披露。
- 语法无法解析的围栏交回原生 Markdown 按原始文本展示。
- 子树校验失败时仅将该子树降级为文本节点，同级与父级布局保持正常渲染。
- 挂钩边界捕获到运行异常时，回退为带 `data-miopiik-embed-fallback` 属性的纯文本节点。

## 用法示例

模型直接在 Markdown 回复中输出以下内容，无需调用工具。

行内 token 与正文混排：

~~~md
构建 {{badge:success:通过}}，耗时 {{badge:neutral:42s}}；状态 {{icon:check}}。
本地验证命令：{{code:npm test}}
~~~

包含本地状态、指标、图表、表格与分段控件的 `iui` 围栏块：

~~~md
这轮发布检查的结果 {{badge:success:2/3}}：

```iui
<ui title="发布检查" fallback="本轮 3 项检查：解析通过、校验通过、渲染观察中">
  <state name="range" value='{"total":"3","passed":"2","series":[["解析",12],["校验",9],["渲染",7]]}'/>
  <column gap="md">
    <row gap="md">
      <metric label="检查项" value="$state.range.total" unit="项"/>
      <metric label="已通过" value="$state.range.passed" unit="项" tone="success" delta="+1"/>
    </row>
    <segmented label="轮次" bind="$state.range" options='[{"label":"本轮","value":{"total":"3","passed":"2","series":[["解析",12],["校验",9],["渲染",7]]}},{"label":"上轮","value":{"total":"3","passed":"1","series":[["解析",11],["校验",8],["渲染",6]]}}]'/>
    <grid columns="2">
      <chart kind="bar" series="$state.range.series" source="演示数据"/>
      <table columns='["检查","结果"]' rows='[["解析","通过"],["校验","通过"],["渲染","观察中"]]'/>
    </grid>
  </column>
</ui>
```
~~~

等效的 `iui/1` JSON AST 格式：

~~~md
```iui
{"version":"iui/1","title":"组件使用","fallback":"组件使用：metric 2，chart 1","state":{},"root":{"id":"root","type":"column","props":{"gap":10},"children":[{"id":"m1","type":"metric","props":{"label":"组件","value":"3","unit":"个"},"children":[]},{"id":"t1","type":"table","props":{"columns":["类型","数量"],"rows":[["metric",2],["chart",1]]},"children":[]}]}}
```
~~~

[index.js](index.js) 注入的系统提示词分两层：常驻部分只给可操作的表达规则与最低限度语法；长示例与完整属性细节放在「增强视觉构思」开启后的按需层。用不用、用多少交给模型按内容判断：短答或用户明确要纯文字时只回文字，只有关系或变化值得比较时才用图表或控件。提示分层、表达时机与真实能力核对见 [docs/EXPRESSION-TIMING.md](docs/EXPRESSION-TIMING.md)，固定钟点验收记录见 [docs/FIXED-MOMENTS-ACCEPTANCE.md](docs/FIXED-MOMENTS-ACCEPTANCE.md)，相关审计记录见 [docs/IUI-NATURAL-OUTPUT-AUDIT.md](docs/IUI-NATURAL-OUTPUT-AUDIT.md)。

## 支持范围

| 项 | 要求 |
|---|---|
| DSH | DSH Web（`web` profile），覆盖 `0.2.2-rc.1`、`0.2.2-rc.5`、`0.2.3-alpha.4` 的聊天构建。 |
| Node.js | `>= 23.6`（`package.json` `engines`）。 |
| DSH CLI | `dsh plugin --profile <profile> add/remove`。 |
| 浏览器 | Chromium（隔离 DOM 测试环境）。 |

完整支持矩阵见 [docs/SUPPORT-MATRIX.md](docs/SUPPORT-MATRIX.md)。

## 安装、升级、回滚

将插件装到要使用的 DSH Web profile。聊天内联渲染依赖第 3 步生成的本地宿主补丁。

### 前置条件

- 可修改 profile 的 DSH Web 安装（基线 `0.2.2-rc.1`）。
- Node.js `>= 23.6`，且 `PATH` 中包含 `dsh` CLI。
- 本仓库 [`v0.3.0` 版本](https://github.com/Chillizu/miopiik-iui/tree/v0.3.0)的本地 checkout，用于生成宿主补丁。

### 安装

1. 将插件安装到目标 profile。

   ```sh
   dsh plugin --profile <profile> add miopiik-iui@0.3.0
   ```

   也可在 DSH Web 的「插件 → 实验性插件」启用「自定义插件索引」，打开「发现 → 添加索引源」，粘贴 [MiOpIIk 索引地址](https://raw.githubusercontent.com/Chillizu/miopiik-iui/main/dsh-index.json)，安装 **MiOpIIk IUI**。随后继续配置下方的宿主补丁。

   若使用发布包，从 [GitHub Release](https://github.com/Chillizu/miopiik-iui/releases/tag/v0.3.0) 下载 `miopiik-iui-0.3.0.tgz` 和 `SHA256SUMS.txt`，在下载目录校验并安装。

   ```sh
   sha256sum -c SHA256SUMS.txt
   dsh plugin --profile <profile> add ./miopiik-iui-0.3.0.tgz
   ```

   开发时可直接用 checkout 的绝对路径安装。

   ```sh
   dsh plugin --profile <profile> add /absolute/path/to/miopiik-iui
   ```

   也可使用封装脚本 [tools/install-plugin.mjs](tools/install-plugin.mjs)（默认 dry-run；写入运行中的 `web` profile 需显式加 `--allow-running-profile`）：

   ```sh
   node tools/install-plugin.mjs --profile <profile> --mode link            # dry-run
   node tools/install-plugin.mjs --profile <profile> --mode link --execute  # 实际执行
   ```

2. 校验浏览器 bundle 与源码同步：

   ```sh
   node tools/build.mjs --check
   ```

3. 从 DSH 安装目录生成 `ui-chat` 补丁 fork（自动探测常见全局 npm 前缀，或通过 `MIOPIIK_DSH_DIR` 指定）：

   ```sh
   MIOPIIK_DSH_DIR=/path/to/dsh/installation node tools/fork-chat-embeds.mjs
   MIOPIIK_DSH_DIR=/path/to/dsh/installation node tools/fork-chat-embeds.mjs --check
   ```

   默认 fork 生成在 `upstream/dsh-client-ui-chat-embeds/`，可通过 `MIOPIIK_FORK_DIR` 改到临时目录。`--check` 只读比对生成文件和依赖，在无 DSH 安装或无生成物时跳过。请在目标进程未使用此目录时更新。详见[补丁说明](docs/UPSTREAM-MARKDOWN-EMBED.md)。

4. `0.2.2-rc.1` 在目标 profile 内将 `@deepseek-ai/dsh-client-ui-chat` 链接到生成的 fork。`0.2.2-rc.5` 和 `0.2.3-alpha.4` 在[隔离 DSH 安装副本](docs/UPSTREAM-MARKDOWN-EMBED.md#54-挂载与回滚命令)内链接该包。

   ```sh
   cd <profile>/node_modules/@deepseek-ai
   [ -e dsh-client-ui-chat ] && mv dsh-client-ui-chat dsh-client-ui-chat.bak
   ln -s /absolute/path/to/miopiik-iui/upstream/dsh-client-ui-chat-embeds dsh-client-ui-chat
   ```

5. 重启该 profile 的 DSH Web 服务并刷新浏览器，在 **Plugins -> Installed -> MiOpIIk IUI** 中确认状态。

### 升级

1. 运行 `dsh plugin --profile <profile> add miopiik-iui@<新版本>`，也可用新 checkout 或 tarball 路径替换 npm 包名。
2. 在新版本目录执行 `node tools/build.mjs --check`。
3. 若 DSH 版本已升级，重新执行 `node tools/fork-chat-embeds.mjs` 与 `--check`。
4. 重启 DSH Web。历史消息无需迁移，查看时按新版本渲染。

### 卸载

1. 从 profile 移除插件：

   ```sh
   dsh plugin --profile <profile> remove miopiik-iui
   ```

2. 将 `<profile>/node_modules/@deepseek-ai/dsh-client-ui-chat.bak` 移回原名。
3. 重启 DSH Web，聊天恢复为原生 Markdown 渲染。

### 回滚

- **快速关闭渲染（无需重启服务）：** 在 **插件 → 已安装 → MiOpIIk IUI** 关闭开关，或在浏览器控制台执行：

  ```js
  localStorage.setItem("miopiik.markdownEmbeds", "0"); location.reload()
  ```

- **完整回滚：** 按[卸载](#卸载)步骤移除插件并恢复原 `ui-chat` 软链，重启 DSH Web。

### 未打补丁时

当仅安装 `miopiik-iui` 插件而未挂载 `ui-chat` fork 时：

- 聊天中的 `iui` 围栏按普通代码块显示，行内 token 按字面文本显示。
- 插件页与页面内的实时预览正常工作。
- 设置页诊断显示「未检测到补丁 · 仅设置页预览可用」。
- host 侧提示词约定仍会注入，模型输出的 IUI 块在挂载补丁前均以代码块呈现。

## 配置

| 项 | 位置 | 作用 |
|---|---|---|
| 浏览器偏好 `miopiik.markdownEmbeds` | 浏览器 `localStorage` | `"0"` 关闭当前浏览器的聊天内 IUI 渲染；其他值或未设置时开启。切换后自动刷新页面。 |
| 渲染开关（UI） | **插件 → 已安装 → MiOpIIk IUI** | `miopiik.markdownEmbeds` 的界面开关，仅作用于当前浏览器。 |
| `enhancedVisuals` | DSH profile 的 `miopiik-iui` 配置 | 布尔值，默认 `false`。「增强视觉构思」修改此项；开启后额外注入构图方法、完整语法细节与示例，下次模型请求装配提示词时生效。 |
| 宿主补丁标记 `globalThis.__miopiikMarkdownEmbedsHost` | 浏览器 `globalThis` | `ui-chat` 挂钩加载时置为 `true`，供设置页诊断读取。 |
| 嵌入注册表 `globalThis.__miopiikMarkdownEmbeds` | 浏览器 `globalThis` | 由 `client.js` 注册（含 `segments`、`renderInline`、`renderBlock`）。 |
| bundle patch `cordis.patch.yml` | 包根目录（`dsh.bundle.patch`） | 向 DSH 声明 host 与 client 入口。 |

浏览器渲染开关仅控制前端呈现；插件在 profile 中启用期间，`index.js` 的系统提示词片段保持注入。

也可在目标 profile 的 `cordis.patch.yml` 中开启增强模式。需要对比开关效果时，两种模式各开一个新会话，避免历史提示和回复影响对照。

```yaml
- id: miopiik-iui
  config:
    enhancedVisuals: true
```

## 安全与权限

- **组件白名单。** 模型输出经解析和校验后生成受控 `iui/1` AST，阻断任意 HTML、`innerHTML`、`eval`、动态样式表与脚本注入。
- **零网络请求。** 图表渲染为内联 SVG，图标使用内置字形，不发起 `fetch`、XHR、WebSocket 或外部资源加载。
- **纯本地交互。** `segmented`、`toggle`、`slider`、`input` 等控件仅更新当前消息的本地 React 状态，不调用工具、不发送消息、不触发模型回合。
- **无自定义事件处理器。** 忽略模型传入的任意 `on*` 属性。
- **资源预算与键名过滤。** 限制节点数、树深度、图表点数、选项数、文本长度及表格/状态字节大小；过滤 `__proto__`、`constructor`、`prototype` 等危险键名。
- **受限链接协议。** 链接仅允许 `https://...`、站内 `/...` 与 `#anchor`。
- **局部错误隔离。** 非法子树局部降级为文本节点；非法根节点回退为 `fallback` 文本；挂钩异常回退为纯文本 span，其余 Markdown 正文保持原样。
- **零日志写入。** 插件不写磁盘日志或工作区文件，仅在浏览器 `localStorage` 保存渲染开关偏好。

## 测试与开发

```sh
npm test                      # node --test —— 离线单元与结构测试
npm run check                 # npm pack + 解包 + 逐文件语法 + import 图覆盖检查
npm run build:check           # 校验 client.js 与源码一致
npm run icon:check            # 图标资产静态检查
node tools/fork-chat-embeds.mjs --check
```

- `npm test` 完全离线运行，覆盖切分器、`miopiik-ml` 解析、`iui/1` 校验、表格/图表归一、旧协议只读映射、设置页 bundle 与发布就绪检查。
- 当本机可解析到 DSH 安装（或设置 `MIOPIIK_DSH_DIR`）时运行 fork 生成器回归测试，否则自动 skip；只读 `--check` 的无宿主路径始终执行。
- 当本机存在 Chromium（或设置 `CHROMIUM_PATH` / `MIOPIIK_CHROMIUM`）时运行插件页与设置页的隔离 DOM 测试，否则自动 skip。
- `tools/` 下的端到端脚本（`e2e-gallery-replay.mjs`、`e2e-iui-user-sessions.mjs`、`e2e-playwright.mjs`、`e2e-dual-settings.mjs`、`e2e-legacy-replay.mjs`、`e2e-iui.mjs`、`e2e-iui-model.mjs`）需配合运行中的本地 DSH Web 使用，说明见 [docs/DEV-TOOLS.md](docs/DEV-TOOLS.md)。
- CI（[.github/workflows/ci.yml](.github/workflows/ci.yml)）在 Node 23.6.0、24.x、26.x 上执行单测、`npm run check`、`npm run build:check` 与 `npm run icon:check`。

## FAQ

**为什么 `0.1.1` 是正式版，却仍然要打宿主补丁？**

插件包可以独立安装。聊天内联渲染还需要为实际 DSH 版本生成的宿主 fork。详见[支持矩阵](docs/SUPPORT-MATRIX.md)。

**不打 chat 补丁会怎样？**

插件仍可安装，插件页实时预览正常渲染，设置页诊断显示「未检测到补丁 · 仅设置页预览可用」；聊天中的 `iui` 围栏显示为普通代码块，行内 token 显示为字面文本。

**会影响历史会话数据吗？**

不会。会话日志保持原始 Markdown 文本不变；旧 `ink-view` 围栏在渲染时做内存只读映射，不写回账本；关闭渲染开关即可恢复原始 Markdown 显示。

**需要同时安装 MiOpIIk Agent 吗？**

不需要。`miopiik-iui` 与 `miopiik-dsh` 彼此独立，可单独或同时安装。

**关闭渲染开关后消息会发生什么变化？**

仅改变当前浏览器的显示方式：`iui` 围栏显示为代码块，行内 token 显示为普通文本，底层会话消息不变。

## 局限

- **版本耦合的实验性补丁。** 每次升级至受支持的 DSH 版本，应重新生成 `ui-chat` fork。遇到不支持的构建时，生成器会在复制文件前报错。
- **本地 fork 不可作为官方包发布。** `upstream/dsh-client-ui-chat-embeds/` 仅供本地受控 profile 链接使用。
- **旧 `ink-view` 仅做只读回放。** 七 Widget 协议已退役；历史数据零迁移，由只读 legacy adapter 映射回放，`choice` 动作不执行，无法映射的 spec 只显示固定中性提示并在默认收起的「查看原始内容」中提供完整原文（旧 spec 的 `fallback` 字段不进入读者视图），不写回账本。
- **无障碍验证范围。** Chromium 覆盖 360px、420px 和桌面宽度下的栅格折叠、表格键盘滚动和触摸目标尺寸。完整屏幕阅读器测试暂未覆盖。
- **模型输出受提示词引导。** 输出约定通过 system prompt 注入，模型遵从率分析见 [docs/IUI-NATURAL-OUTPUT-AUDIT.md](docs/IUI-NATURAL-OUTPUT-AUDIT.md)。

## 贡献

- 修改协议与校验请编辑 `shared/`，修改组件请编辑 `renderer.js`，随后执行 `node tools/build.mjs` 重新生成 `client.js` 并一并提交。
- 请勿直接手改 `client.js`、`patches/chat-markdown-embeds.patch` 或 `upstream/`。
- 保持零第三方运行时依赖；新增组件需包含白名单注册、属性校验、预算限制、降级逻辑与单元测试。
- 提交 PR 前运行 `npm test`、`npm run check`、`npm run build:check` 与 `npm run icon:check`。
- 保持 `icon.svg` 与原稿逐字节一致（由 `npm run icon:check` 校验）。

## 许可

MIT。见 [LICENSE](LICENSE)。
