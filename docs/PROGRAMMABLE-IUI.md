> 旧版 0.5.x 存档。0.6.0 请参阅[原生 JavaScript 与迁移指南](../tools/script-lab/README.md)。

# IUI 标记与示例

## 句子里的标记

在助手的普通 Markdown 里直接写，或放入同一个 `html` 片段。没有额外的卡片、脚本或工具调用。只需要强调短词时，让其余文字按原来的段落、列表或表格排版。

~~~markdown
登录<mi-tag tone="success" shape="pill">已上线</mi-tag>，支付还在<mi-tag tone="warn" shape="box">联调</mi-tag>，<mi-icon name="clock"></mi-icon>下午三点再看。

本周验收 <mi-number>13</mi-number> / 20 项 <mi-meter value="65"></mi-meter>。接下来<mark>先看登录</mark>。
~~~

| 标记 | 可选项与行为 |
|---|---|
| `mi-tag` | 默认是小圆角浅底标签。用 `shape="pill"` 显示胶囊，`shape="box"` 增加细描边。 |
| `mark` | 默认浅黄底。文字可以换行。 |
| `mi-number` | 保持原数值和单位，使用等宽数字与稍重字重。 |
| `mi-icon` | `name` 选择 clock、check、alert、info、calendar、star、flag、pin、x、dot、arrow-right、spark、chart、layers、shield、inbox、milk、bean、drop、leaf、sun、moon 或 bolt。装饰图标默认对辅助技术隐藏，图标独立传意时用 `label` 提供短说明。 |
| `mi-meter` | `value` 为 0 到 100 的百分数，最多两位小数。自带文字读数，相邻纯文本已写出同一百分比时仅显示进度条。 |

都可用 `tone` 选 neutral、success、warn、danger、brand、blue、purple、pink、teal。标签、数字与高亮只包短纯文本。图标和进度条留空，写完整结束标签。正文中每个相邻文本段最多解析 80 个标记，单个标记限 160 个字符。跨行、跨 Markdown 元素、未知属性和未闭合的标记在回复完成后保留原文。讲解语法时用反引号包住源码。

目前 DSH 的围栏插槽仅处理块。浏览器插件依据助手行和 Markdown 正文标识识别相邻文本节点，只构造受支持的文字与内置 SVG。链接、代码、思考区和用户消息不参与。选中正文复制可以取得可见文字，原始会话仍保留模型写出的标记。浏览器的「在聊天中显示 IUI」开关同时控制行内显示与围栏。HTML 片段中的样式可用局部 CSS 覆盖。

## 一条回复里的 HTML

从 0.5.0 起，助手用 Markdown 的 `html` 围栏生成整块图文。普通正文、局部 CSS、原生 HTML 和内联 SVG 可直接组合。原生 `details`、`summary` 和单选控件常常就够用了。需要连续计算、拖动、联动或数据图表时，在同一份 HTML 里加入下列扩展。给用户看源码时使用 `text` 围栏。

每个片段独立。输入的 `name`、拖动点和派生量共享名称空间，名称用英文字母开头，后续可含数字与下划线，最多 64 个字符。请给自定义元素写完整结束标签。浏览器按 HTML 规则处理它们，自闭合写法会吞掉后面的内容。

```html
<label>单价 <input name="price" type="range" min="1" max="20" value="8"></label>
<mi-calc name="income" expr="$state.price * 15"></mi-calc>
<p>卖出 15 杯，收入 <mi-value expr="$state.income">—</mi-value> 元。</p>
<mi-chart kind="bar" series='[["目标",150],["实际",$state.income]]'></mi-chart>
<p mi-if="$state.income >= 150">达到目标。</p>
<button type="reset">恢复初值</button>
```

### 可选布局

在同一片段内可以混用原生排版、局部 CSS 和以下类。新加的类只影响明确标记的容器，间距可用 `gap` 覆盖。自绘 SVG 里的坐标由作者控制。

| 容器类 | 直接子项的排布 |
|---|---|
| `.mi-stack` | 依次纵排 |
| `.mi-wrap` | 横排，空间不足时整项换行 |
| `.mi-grid` | 等宽自适应分栏，最小列宽由 `--mi-min` 设置，默认 160px，容器更窄时缩到一列 |
| `.mi-flow` | 按文档顺序折行，在后续项前加箭头，换行时箭头跟随后项 |

`.mi-flow` 的每项用一个 HTML 容器包住，推荐有序列表与列表项。连接符由子项的 `::before` 生成。用 `hidden` 或 `mi-if` 隐去的项会退出连接序列。任意 CSS 隐藏规则、自行写入的箭头和裸文本不参与识别。需要分支、回路或带标签的连线时可用 `mi-diagram`。

### 状态与图形

- `range`、`number` 提供数值，`checkbox` 提供布尔值，`text`、`search` 提供文本。单选 `select` 或一组同名 `radio` 将数字选项转为数值，其他选项保留文本。`mi-slider` 可用 `name`、`label`、`min`、`max`、`step`、`value` 生成带标签的原生滑块。含扩展的片段中，`button type="reset"` 同时恢复局部初值。
- `mi-calc` 和 `mi-value` 的 `expr` 复用[受限表达式引擎](../shared/iui-expr.js)。`$state.名称` 可读取控件与派生值。派生量按依赖排序，不能循环或覆盖输入。`mi-value` 输出纯文本，失效时使用作者给的文字或短横线。
- 条件可以写在元素的 `mi-if` 属性上，也可以用 `<mi-if expr="…">…</mi-if>` 包住内容。两种写法都只在表达式结果为布尔真时显示，缺失或无效的表达式会留下诊断。
- 给 SVG 写 `viewBox`，给 `circle` 写 `mi-drag` 和初始 `cx`、`cy`。支持鼠标、触摸指针和方向键。`at($state.point, 0)` 和 `at($state.point, 1)` 读取横纵坐标。动态属性给已有几何属性加 `mi-` 前缀，只接受有限数值。圆和椭圆支持中心和半径，直线支持两端坐标，矩形支持坐标、尺寸和圆角，`text` 与 `tspan` 支持坐标。SVG 内使用原生图元，读数标签放在 SVG 外。

```html
<svg viewBox="0 0 240 100" aria-label="移动圆点观察距离">
  <line x1="20" y1="50" mi-x2="at($state.point, 0)" mi-y2="at($state.point, 1)" stroke="currentColor"/>
  <circle mi-drag="point" cx="120" cy="50" r="10" fill="var(--mi-accent)"/>
</svg>
距离 <mi-value expr="round(hypot(at($state.point, 0) - 20, at($state.point, 1) - 50))"></mi-value>
```

- SVG 的 `use` 可以绑定 `mi-x`、`mi-y`、`mi-width`、`mi-height`。在片段内给每个定义使用唯一的 `id`，再以 `href="#图形名"` 引用。渐变、遮罩、裁切和复用沿用原生 SVG 写法。
- 在 `g` 或 `use` 上，IUI 在原有 SVG `transform` 后依次追加 `mi-translate`、`mi-rotate`、`mi-scale`。平移用 `[x,y]`，旋转用角度或 `[角度,cx,cy]`，缩放用倍数或 `[sx,sy]`。点坐标从右向左应用变换。需要其他顺序时可嵌套 `g`。避免用 CSS 的 `transform` 覆盖同一元素的属性。
- 变换使用数值表达式，每项必须有限且绝对值不超过 1,000,000。无效时仅停用出错的那部分，保留原有静态变换和其余有效绑定。缩放到零时，内部拖动点会暂停响应指针和方向键，恢复缩放后可以继续移动。可试用[交互插画](examples/valley.html)。
- `mi-opacity` 控制 SVG 透明度。`mi-draw` 控制 path、line、polyline、polygon、circle、ellipse、rect 的描边进度。先给图形设置 `stroke`，绑定期间由 IUI 设置 `pathLength`、`stroke-dasharray` 和 `stroke-dashoffset`。两种表达式都接受 0 到 1，越界时恢复作者的属性并记录诊断。

### 数据组件

| 组件 | 写法 |
| --- | --- |
| `mi-chart` | `kind` 支持 bar、line、donut 和 interval。`series` 可用 JSON、状态引用或数组表达式。线性折线用 `x-scale="linear"` 和升序坐标对，单位用 `x-unit`、`y-unit`。区间的每项为泳道名、开始、结束、标签和可选色调。 |
| `mi-table` | 用 `columns` 标题数组和 `rows` 二维数组。行可用表达式。`filter` 可引用命名搜索框的文本。静态数据也可直接用原生表格。 |
| `mi-diagram` | 用 `mi-lane` 分列，列内用 `mi-node`，列间用 `mi-edge`。列写 `label`，节点写 `id`、`label` 和可选 `note`，连线用 `from`、`to` 引用节点。 |

普通点列写成 `[40,37.5,30]` 或 `[["第一周",40],["第二周",37.5],["第三周",30]]`。没有指定数值横轴或时间标记的单条折线也接受 `[["留存率",40,37.5,30]]`，横轴从 1 开始按顺序编号。需要真实横坐标时，显式给出每个点的 `[x,y]`。多条线共用横轴时写成 `[["甲",[[1,40],[2,30]]],["乙",[[1,35],[2,32]]]]`。每个坐标对只接受两个值。

线性折线和区间可用 `cursor` 标记游标，或用 `scrub` 为用户可拖动的时间轴提供标签，`name` 和 `value` 提供游标状态与初值。`marks` 接受时间与标签二元组列表，`play` 为 0.5 至 60 秒的播放时长。柱图以零为基线。环图遇到负值或非正合计时会提示并保留数值。

### 关系图里的插画

`mi-node` 留空时显示原有文字框。放入图标、SVG、HTML 或控件时，节点按内容大小排版，IUI 负责列间连线。使用 `label` 在插画下方显示标题。自行排好标题时可以省去 `label`，IUI 从 `strong` 或节点文字提取图例名称。纯图形请提供 `label`。节点 id 由英文字母或下划线开头，只用英文、数字、下划线和连字符，长度不超过 32。

```html
<mi-diagram>
  <mi-lane label="原料">
    <mi-node id="a" label="牛奶"><mi-icon name="milk"></mi-icon></mi-node>
    <mi-node id="b" label="浓缩"><mi-icon name="bean"></mi-icon></mi-node>
  </mi-lane>
  <mi-lane label="成品">
    <mi-node id="c"><strong>拿铁</strong></mi-node>
  </mi-lane>
  <mi-edge from="a" to="c"></mi-edge>
  <mi-edge from="b" to="c"></mi-edge>
</mi-diagram>
```

[拿铁与美式](examples/coffee.html)共用杯型、裁切和高光，滑块同时改变两杯的液面与配方读数。[充电示意](examples/charge.html)用一个图标和两条数值绑定控制圆环和闪电。将各文件内容放入单个 `html` 围栏即可试用工作区版本。两份示例都由作者编写。用 [React DOM 浏览器回归](../tools/e2e-illustrated.mjs) 检查窄屏、连线、换色与复位。

### 生命周期与边界

流式期间保留 HTML 预览。片段完成后，宿主[读取扩展](../shared/html-elements.js)，在片内绑定[原生控件和拖动点](../shared/html-controls.js)，并通过 React portal 将已校验的数据组件挂到对应位置。宿主需要提供 `react-dom` 的 `createPortal` 才能显示这些数据组件。主题变化不重置状态。跨消息、跨片段不共享状态。

单片 HTML 源码最多 262,144 个字符，最多 120 个扩展和命名控件，共用 16 KB 状态预算，派生量最多 64 个。普通静态排版无需声明。单表最多 12 列、200 行，每张图最多 60 个数据点，关系图最多 6 列、24 个节点和 24 条连线。无效内容可在外层 iframe 的 `data-iui-degraded` 与 `data-iui-diagnostics` 检查，组件可提供 `fallback` 文本。HTML 沙箱不开放脚本，不依赖事件属性、网络、表单提交或跳转。高度按内容调整，最高 1600 像素。

### 主题与操作

正文、表格和控件跟随 DSH 字号及主题，局部 CSS 可以覆盖。主题变化保留选中状态。用 `.mi-primary` 标识主要按钮，文字和底色分别使用 `--mi-on-accent` 与 `--mi-accent`。

- 原生水平滑杆和 `mi-slider` 默认提供触摸、焦点和键盘反馈。自绘、独立强调色、刻度或竖排滑杆保留自定义外观。
- 拖动时数值和柱形跟随输入，离散切换有短过渡。减少动态效果的系统偏好会关闭预设过渡，作者的 CSS 动画需单独处理。
- 嵌入图表沿用所在区域的背景。宽表在表内滚动，`mi-table` 也支持键盘滚动。
- 同一 SVG 只有一个有效拖动点时，几何属性中单独出现的 `at(0)` 或 `at(1)` 可定位到它。多点或跨图时请写完整引用。

## 历史消息兼容

`htmlFirst` 已停用，旧 profile 中的值会被忽略。模型只收到 HTML 的写法。旧消息仍可使用独立的 `iui` 围栏，内容是一个 `<ui fallback="文字摘要">…</ui>` 根节点或 `iui/1` JSON AST。下文仅记录历史格式。两类片段不互相嵌套。客户端继续注册 `html`、`iui` 两个读取入口。[JavaScript 离线实验](../tools/script-lab/README.md)使用独立环境，未随包分发。

历史消息中，若滑块、分段选择、开关或输入框的裸绑定名与已声明的顶层初值完全一致，读取时会补全 `$state.` 前缀。派生量、嵌套路径和按钮动作沿用原校验规则。

声明式读数支持 `text` 的 `text` 属性和 `metric` 的 `value` 属性。为兼容历史输出，也接受这两种元素的只读 `bind`，仅用于已声明的顶层状态或派生值，显式值和正文优先。

### 旧格式速查

| 用途 | 标记与示例 |
| --- | --- |
| 文字与布局 | `row`、`column`、`grid`、`card`、`details`、`text`、`badge`、`metric`、`progress`、`steps`、`callout` |
| 局部状态 | 用 `state` 声明初值，`bind` 连接控件，`derive` 计算只读值，`when` 与 `is` 控制显隐。见[交互样例](../test/fixtures/natural/toy-decoder.md)。 |
| 数据 | `chart` 和 `table` 使用前述点列、区间和行列格式。见[数据样例](../test/fixtures/gallery/zone6-chart-metric.iui)。 |
| 图形 | `diagram` 使用 `lane`、`node`、`edge`。[关系图样例](../test/fixtures/gallery/zone5-diagram.iui)展示多列布局。`drawing` 在指定宽高的画布中放置图元。 |

旧版 `drawing` 中，`circle` 用 `drag` 声明可访问名称，`at` 绑定可写坐标。鼠标、触摸和方向键可以移动点，按住 Shift 每次移动十格。流式输出、派生量和 `repeat` 模板中的点只读。

```xml
<ui fallback="移动端点，观察线段随之变化。">
  <state name="p" value="[160,70]"/>
  <drawing width="240" height="120" label="从固定点到可移动点">
    <line from="[30,60]" to="$state.p" stroke="accent"/>
    <circle at="$state.p" r="9" fill="accent" drag="端点"/>
  </drawing>
  <button label="复位" action="reset" bind="$state.p"/>
</ui>
```

完整属性、类型及预算见[组件校验](../shared/iui-ast.js)与[表达式实现](../shared/iui-expr.js)。
