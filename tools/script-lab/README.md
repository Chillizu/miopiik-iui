# 离线 JavaScript 试验

此目录只用于评估已审阅的合成样本。没有修改 DSH 的围栏注册表，不会随 npm 包安装。聊天中的 `html` 片段用受限表达式实现本地计算和联动。历史 HTML 不会获得执行权限。

## 回放

在 Linux 上使用仓库现有的 Node 开发环境，另需 Bubblewrap、GNU timeout、位于 `/usr/lib/chromium/chromium` 的 Chromium，以及 DSH 的 Playwright 和主题源文件。路径配置参见 [dev-env.mjs](../dev-env.mjs)。从仓库根目录启动。以下第二条命令把本页唯一的示例输出到新建临时文件夹。

~~~sh
node tools/script-lab/check.mjs
node tools/script-lab/replay.mjs tools/script-lab/README.md "$(mktemp -d)/demo.png" --dark
~~~

```iui-js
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

示例用于验证脚本执行。这个规模的计算在日常聊天里用 `mi-value` 即可。回放器只接受一个完整的 `iui-js` 围栏，最多 64 KiB。命令行截取启动后的一个画面，目标文件已存在就停止。测试可导入 `replay(markdown, inspect, {width, height, dark})`，在本机编写的 `inspect({page, frame})` 回调中用 Playwright 点击、拖动并断言输出。宿主不接受样本提供的回调、文件名或路径。

## 生成

[prompt.mjs](prompt.mjs) 只供一次性测试 profile 注入。在临时插件副本的 `apply(ctx, config)` 中调用 `applyScriptLab(ctx)`。需要验证短篇幅指引时改用 `applyScriptLab(ctx, {brief: true})`。两组都应使用同样的题目、模型、权限和工具，记录首段正文、完成时间、输出 token、调用轨迹和实际可操作性。未完成的轮次也应留在记录中。简短提示不保证耗时或字数。

模型生成与浏览器回放是两个过程。前者仍需模型服务，应使用空工作区、隔离配置和不需要文件或代理工具的宿主。生成完成后先审阅正文。不要将流式文本、历史聊天或任意外部内容自动送入回放器。

## 隔离范围

- 每次创建临时 Chromium，保留浏览器沙箱。Linux 启动器另建网络和进程命名空间，只挂载运行库、字体和必要的系统目录，使用独立的临时目录。缺少隔离依赖时直接失败。外部计时器在 45 秒后终止浏览器。
- 主题取自本地 DSH 的两张样式表。外壳在内存中提供，子文档只收到解析后的预设与样本，使用 `sandbox="allow-scripts"`，不授予同源权限。没有 DSH 页面、登录信息、工具或消息桥。浏览器上下文离线，拦截请求，子文档的 CSP 限制脚本、子资源、连接、嵌套文档、Worker 和表单。
- 离线回放不等于生产隔离。未提供单样本内存配额、完整的资源调度、跨浏览器验证或恶意内容安全审计。不要给日常 HTML 的同源测高帧追加脚本权限。
