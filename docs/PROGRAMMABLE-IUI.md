# IUI 标记与示例

`iui` 围栏接受一个 `<ui fallback="文字摘要">…</ui>` 根节点，或一个 `iui/1` JSON AST。基础示例见 [README](../README.zh-CN.md#使用)。围栏内的段落可使用 `<badge>`、`<icon>`、`<code>`、`<a>` 等行内组件；围栏之外只按原生 Markdown 渲染。

## 组件

| 目标 | 标记 |
|---|---|
| 排版和文字 | `row`、`column`、`grid`、`card`、`details`、`text`、`p` |
| 状态、读数和步骤 | `badge`、`metric`、`progress`、`steps` / `step`、`callout` |
| 固定选项和趋势 | `table columns rows`，`chart kind series`（`bar`、`line`、`donut`、`interval`） |
| 局部交互 | `views` / `view`、`segmented`、`toggle`、`slider`、`input`、`button` |
| 关系和几何 | `diagram` / `lane` / `node` / `edge`，或 `drawing` 与几何图元 |

普通正文适合解释原因和结论。少量方案可用 `views` 或 `card` 对照，线性步骤用 `steps`，逐格核对多字段才优先 `table`；读者需要试条件时用切换。核心内容应能通过 `fallback` 读到。`enhancedVisuals` 注入的示例是模式参考，请按当下内容重排，不要照搬。

## 局部状态

`state` 的 `value` 使用 JSON。`bind="$state.name"` 把控件连到可写输入。`derive` 产生只读值，读数、坐标、表格行和图表数据可复用结果。`when="$state.name"` 和可选的 `is="value"` 控制显隐。

~~~markdown
```iui
<ui fallback="通过率等于通过人数除以总人数。">
  <state name="passed" value="18"/>
  <slider label="通过人数" bind="$state.passed" min="0" max="30" step="1"/>
  <metric label="通过率" value="round($state.passed / 30 * 100, 1)" unit="%"/>
</ui>
```
~~~

`views` 的每个 `view` 提供 `label`，可加 `caption`。绑定状态时，声明 2–6 个视图，每个 `value` 是互不相同的 JSON 标量，初始状态为其中一项。按钮提供 `set`、`append`、`pop`、`reset` 和点击触发的 `copy`。

求值语法、函数与预算见 [表达式实现](../shared/iui-expr.js)和[组件校验](../shared/iui-ast.js)。[可运行样例](../test/fixtures/natural/toy-decoder.md)演示追加、撤销和派生计算。

## 时间轴与绘图

区间行格式为 `[轨道名, 起点, 终点, 标签, 可选色调]`。数值折线使用按横坐标排序的 `[x,y]` 点。两类图都可用 `scrub` 创建时间滑轨，`bind` 共享时刻，`cursor` 跟随时刻，`marks` 标记阶段。滑轨或滑块可用 `play="6"` 让读者启动 6 秒播放。

```xml
<chart kind="interval" label="共享时间轴" x-unit="分"
  domain='[0,4]' series='[["甲",0,2,"准备"],["乙",1,3,"执行","success"]]'/>
```

`drawing` 用 `width`、`height`、`label` 声明画布。图元包括 `rect`、`circle`、`line`、`path`、`label`，可共享 `[x,y]` 位置、按条件显示、用 `repeat` 复用。直接子图元作为各视图共用的底图。标签对齐用 `start`、`middle`、`end`，字号为 8–64。填充和线条用主题色，例如 `accent`、`muted`、`border`、`warning`、`none`。

```xml
<drawing width="210" height="100" label="路径与目的地">
  <path points='[[40,80],[100,80],[160,40]]' stroke="accent"/>
  <circle at="[160,40]" r="5" fill="accent"/>
  <label at="[160,40]" dy="-12" align="middle" text="目的地"/>
</drawing>
```

IUI 状态作用于当前片段。独立的 `html` 围栏用于静态文档，内容在禁脚本和网络资源的沙箱中显示。
