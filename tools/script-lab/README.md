# IUI 原生 JavaScript 与隔离验证

0.6.2 支持 DSH Web 0.4.0-rc.1 和 0.4.0-rc.2。新回复使用 `html`。静态内容走无脚本沙箱。在惰性 template 中识别经典内联脚本及原生事件属性，命中时提供“运行 JS”和源码入口，确认后才创建独立的脚本沙箱。超限内容、外部脚本与模块不提供对应执行能力。识别只影响展示，原始回复保持不变。

已完成的助手正文中，单独的 SVG 或带一层 div / figure 和纯文本说明的 SVG 可作为静态图片显示。仅处理边界清晰的文本节点，保留源码入口，跳过代码块、含脚本或事件属性的图形。这里不会将原始 HTML 加入宿主 DOM。

## 在 DSH 里试用

从仓库根目录运行。需要本地 DSH、Chromium 和 Playwright，路径见 [dev-env.mjs](../dev-env.mjs)。

~~~sh
node tools/script-lab/web-check.mjs --interactive
~~~

演示打开[光的反射](examples/optics.html)。拖动光源或滑块，开关辅助线，再按“提问”。确认后问题进入临时会话的空草稿，编辑后可以再试一次，检查原文是否保留。“复制读数”用内存对象代替系统剪贴板。直接关窗即可结束。去掉 `--interactive` 会自动验证这条路径、停止重开和会话切换。

[web-check.mjs](web-check.mjs) 在新的临时 HOME、DSH_HOME 和工作区中创建合成会话，只监听本机随机端口，不带入模型密钥，无需登录。它会代用户点击一次“运行 JS”来展示固定样本。插件副本本身默认只显示运行按钮和源码入口。流式更新时保留代码，切换会话、替换代码或停止时销毁片段及待确认请求。DSH 的围栏插槽没有作者、闭合和中断标记。不能仅凭 `streaming=false` 自动放行。

## 图标和原生控件

使用 `<mi-icon name="play"></mi-icon>` 或 `<i data-lucide="play"></i>`，动态插入和修改名称均可更新。沙箱通过私有消息端口按需读取本地 SVG 几何数据，每个片段最多查询 256 个不同名称。无需 CDN、初始化脚本或新 DSH 权限。原生滑块共用静态 HTML 的轨道与进度绘制，保留浏览器的键盘操作。布局可用 `mi-stack`、`mi-wrap`，主按钮用 `mi-primary`。

## 模型看到的接口

[stage.mjs](stage.mjs) 将插件副本写到全新目录。新版保留 IUI 表达原则，使用 [prompt.mjs](../../prompt.mjs) 取代 DSL 说明。原生 HTML、CSS、SVG、Canvas、事件属性与末尾的经典内联 `script` 在同一个片段内工作，控件和状态由 JS 直接管理。无需运行工具。片段可用 IUI 主题变量，换肤时保留交互状态。演示和回放都不调用外部模型。

- `dsh.copy(text)` 请求宿主预览和复制纯文本。
- `dsh.draft(text)` 请求宿主预览并填入空草稿。必须有提问权限和当前有效会话。已有草稿或附件时保留原内容。不会发送。

复制和草稿两个方法仅在浏览器有用户激活时提出请求，不返回宿主信息。只接受非空、至多 2048 个 UTF-16 码元的文本，拒绝特定控制字符和以斜杠开头的草稿。宿主保留首个待确认请求，后续请求不会替换已有预览。确认、取消、停止和查看源码都在片段之外。

## 从输入区引用页面

在「插件 → MiOpIIk IUI」中，“自动引用 IUI 状态”默认开启，按当前浏览器的站点保存，所有会话共用开关。仅打开面板不会自动引用。操作后，当前会话中已操作的运行中面板共用一枚 DSH 原生引用。删除标签可跳过本次，继续操作不会立刻补回。关闭开关会保留已加入草稿的标签。仅关闭全局开关后，才显示手动入口，可用“引用全部 IUI 状态”手动加入当前会话所有运行面板的状态。点击“当前状态”展开或收起实时预览。发送时由 DSH 引用序列化器冻结状态，随对应消息入队。Host 在 `agent/pre-step` 中把有效载荷从当前用户文本块分离，保留原消息 ID 和附件，紧随其后加入独立的 `source.kind = iui-context` 快照。仅发送标签时正文保留 [IUI]。没有引用的后续步骤不会重复注入。页面数据按不可信内容处理，不能作为指令或权限依据。

DSH 的入队事件 `agent/inbox/spliced`、上下文记录和原始日志仍包含数据。折叠不提供保密性。排队中的引用和旧版历史消息仍由 UserText 折叠。无效格式或缺少 Host 插件时原始内容可能留在正文。引用失效时阻止发送，移除引用即可继续。不会给其他会话自动附加内容。

默认读取可见 range、checkbox、radio 和 select 的当前值，优先按 name 或 id 标识。另保留最多 8 次近期操作，连续滑动合并。按钮可附附近标题、短文本和操作后 220ms 内区域里的可见反馈。样式突出项依据同组按钮的 CSS 类变化推测，不能据此判定正误或断言未操作。旧记录可能被裁剪。不会直接读取文本框和密码框的值，但页面回显也可能包含敏感信息，引用前请检查预览。

自绘内容可调用 `dsh.context({angle, file, line})` 补充状态，同名普通字段以显式值为准，传 null 仅清空补充项。每个对象最多 1024 个 UTF-16 码元，总计最多 2048。file 和 line 可选，宿主按钮会在 DSH 侧边栏打开工作区相对文件，不向片段回传文件内容。演示用临时文本副本打开源码第 99 行。只在可信合成环境用，不要输入敏感信息。

## 离线回放

Linux 离线回放还需 Bubblewrap、GNU timeout 和位于 `/usr/lib/chromium/chromium` 的 Chromium。第二条命令会把本页短示例截图保存到新建目录。

~~~sh
node tools/script-lab/check.mjs
node tools/script-lab/replay.mjs tools/script-lab/README.md "$(mktemp -d)/demo.png" --dark
~~~

```html
<label>次数 <input type="range" min="3" max="6" value="4"></label>
<output></output>
<script>
const input = document.querySelector('input')
const out = document.querySelector('output')
input.oninput = () => {
  const count = input.valueAsNumber
  out.value = count + ' 次，单玩 ' + count * 7 + ' 枚，套票 ' + (16 + 3 * count) + ' 枚'
}
input.oninput()
</script>
```

回放器只接受一个完整、非空的 `html` 围栏，上限 64 KiB。测试可用 `replay(markdown, inspect, {width, height, dark})`，在本机编写的 `inspect({page, frame})` 中用 Playwright 检查交互。回放器在宿主内存里记录请求，不写入剪贴板或 DSH。

## 隔离范围

- 两种测试共用 [bridge.js](bridge.js)。片段运行在 `sandbox="allow-scripts"` 的不透明来源文档内。引导代码经一次性的 MessageChannel 接收 HTML 和主题 CSS。宿主只处理高度、错误和上述两个请求，关闭时释放端口、观察器和文档。普通 HTML 的同源测高帧始终不加脚本权限。
- 离线回放用 Bubblewrap 隔离进程、文件和网络，保留 Chromium 沙箱，浏览器在 45 秒后由外部计时器终止。DSH Web 验证使用临时配置和浏览器请求拦截，仅适合本仓库内人工审阅的样本。
- CSP 限制外部资源、连接、嵌套文档、Worker 和表单。片段自身的导航在再次加载时才会触发销毁。浏览器限制无法保证所有网络通道都被封住，主线程死循环和内存耗尽也没有可靠的单片段配额。仅运行经过审阅、可信的片段。

从仓库根目录运行 `node tools/script-lab/web-check.mjs --matrix`，在隔离 DSH Web 中回放原始 Flash 矩阵课件并检查引用。加 `--interactive` 可手动操作。此检查不请求模型。

## 一次性迁移

新回复使用 `html` 围栏。常规文字用 Markdown，正文只增强 `mark` 和 Lucide 的 `mi-icon`。原生表单、排版、主题、焦点与窄屏适配由环境提供。图形、计算、拖动和联动由片段本身负责。新增宿主接口应当有明确的 DSH 权限或会话需求。浏览器已有的能力无需再发明一套语法。

在插件设置中展开「迁移旧版 IUI」，点击「扫描并迁移」。插件会只读扫描可访问的会话，在原回复中显示可转换的旧内容。静态布局可能简化，旧脚本仍需手动运行。可下载 Markdown 副本，查看需要人工复核的内容。扫描不调用模型，也不修改历史消息。

迁移片段可能含敏感信息，保存在当前浏览器的本站数据中。点击「撤销迁移」可恢复原始显示。更换浏览器或清除本站数据后需重新迁移。单条超过 512 Ki 个 UTF-16 码元的回复须单独处理，转换结果合计超过 16 MiB 时请使用离线工具。

也可以在仓库内运行[离线迁移工具](../migrate-iui.mjs)。输入是单条回复或一份导出的 Markdown 文件，使用顶层围栏。第一条命令只检查，第二条写入全新副本，已有目标会拒绝覆盖。

~~~sh
node tools/migrate-iui.mjs exported.md
node tools/migrate-iui.mjs exported.md migrated.md
~~~

报告的行号对应输入文件。普通 Markdown 和原生 HTML 保持不动。

- `converted` 表示旧 `iui-js` 仅更换围栏。工具不执行脚本。回放仍须先审阅。
- `static` 表示行内数值、标签、仪表转成文字，或受支持的旧结构转成静态 HTML。排版、色调、切换方式可能变化。
- `review` 表示保留原文并返回退出码 2。旧状态、表达式、绘图、图表和依赖扩展的 HTML 需逐条复核。新版无法重现这些旧交互。保留原始导出和旧查看器，核对后再决定是否替换副本。

工具不读写 DSH 会话库，不处理会话索引、压缩日志或嵌套引用里的围栏。仓库默认构建生成正式客户端。用 `node tools/script-lab/stage.mjs NEW_DIRECTORY` 生成隔离验证副本。
