# MiOpIIk IUI

**Version 0.6.2** · 正式版 · [English](https://github.com/Chillizu/miopiik-iui/blob/main/README.md)

在 DSH Web 对话中操作图解，带着刚才的选择继续提问。比如拖动离场时间，看看两场演出各会错过几分钟。普通回答仍可只用 Markdown。

![用滑块选择离开 A 舞台的时刻](https://raw.githubusercontent.com/Chillizu/miopiik-iui/v0.6.2/docs/festival.png)

## 安装与升级

适用于 **DSH Web 0.4.0-rc.1 或 0.4.0-rc.2** 和 Node.js ≥ 23.6。请先阅读下方的兼容性和隐私说明。从 [GitHub Release](https://github.com/Chillizu/miopiik-iui/releases/tag/v0.6.2) 下载包，在下载目录运行以下命令。将 web 换成实际的配置名。

```sh
dsh plugin --profile web add ./miopiik-iui-0.6.2.tgz
```

重启对应的 DSH Web 服务并刷新页面，在「插件 → 已安装 → MiOpIIk IUI」查看版本和设置。卸载可运行 `dsh plugin --profile web remove miopiik-iui` 并重启。

**兼容性变化**　默认渲染 html 围栏。未迁移的旧 iui 和 iui-js 围栏会显示源码。旧表达式、图表组件和绑定不再生效。插件不会改写历史消息。依赖旧内容时请保留原始导出和原版环境。仓库提供[一次性迁移工具](https://github.com/Chillizu/miopiik-iui/tree/v0.6.2/tools/script-lab#一次性迁移)，只处理 Markdown 副本，无法转换的内容须人工复核。

## 迁移旧版回复

在插件设置中展开「迁移旧版 IUI」，点击「扫描并迁移」。插件会只读扫描可访问的会话，在原回复中显示可转换的旧内容。静态布局可能简化，旧脚本仍需手动运行。可下载 Markdown 副本，查看需要人工复核的内容。扫描不调用模型，也不修改历史消息。

迁移片段可能含敏感信息，保存在当前浏览器的本站数据中。点击「撤销迁移」可恢复原始显示。更换浏览器或清除本站数据后需重新迁移。

## 使用与隐私

- 模型可组合 HTML、CSS、SVG、Canvas 和原生 JavaScript。控件跟随 DSH 主题，Lucide 图标在本地加载。
- 静态 HTML 自动显示。脚本须点「运行 JS」才执行。**先查看源码，只运行信任的内容。** 脚本使用独立来源的 iframe，限制外部资源和连接。浏览器沙箱无法保证彻底断网，也无法防止页面卡死。请勿输入敏感信息。
- **自动引用 IUI 状态默认开启。** 操作后，当前会话的控件读数、近期操作、可见反馈和片段提供的数据可能随下一条消息发送给模型，并保存在日志中。点击「当前状态」预览，移除引用可跳过本次，也可在插件设置中关闭自动引用。
- 复制和填入空草稿须另行确认，插件不会替你发送消息。可点击文件定位按钮在侧边栏打开工作区文件。

[接口与隔离说明](https://github.com/Chillizu/miopiik-iui/tree/v0.6.2/tools/script-lab) · [Discover 索引](https://raw.githubusercontent.com/Chillizu/miopiik-iui/main/dsh-index.json) · [MIT](LICENSE)
