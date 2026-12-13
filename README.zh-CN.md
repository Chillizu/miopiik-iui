# MiOpIIk IUI · DSH 聊天里的交互图表

<img src="icon.svg" width="96" alt="MiOpIIk IUI 图标">

**Version 0.3.4**（正式版） · 简体中文 · [English](README.md)

MiOpIIk IUI（`miopiik-iui`）为 DeepSeek Harness（DSH）Web 聊天提供交互图表、表格、图解和状态徽章。你可以在同一条 Markdown 回复里并排核对几个方案，也可以切换条件，直接看到图表随之变化。

如果需要后台任务和对话记忆，参阅 [MiOpIIk Agent](https://github.com/Chillizu/miopiik)。

## 安装

使用 Node.js 23.6 及以上版本及 DSH Web profile。已验证的 DSH 版本为 `0.2.2-rc.1`、`0.2.2-rc.5`、`0.2.3-alpha.4` 和 `0.3.0-rc.1`；官方发布构建（`0.2.2-rc.5` 及以后）需在隔离安装副本内挂载补丁。

1. 从 [GitHub 发布](https://github.com/Chillizu/miopiik-iui/releases/tag/v0.3.4)下载 `miopiik-iui-0.3.4.tgz` 和 `SHA256SUMS.txt`，校验后安装。

   ```sh
   sha256sum -c SHA256SUMS.txt
   dsh plugin --profile <profile> add ./miopiik-iui-0.3.4.tgz
   ```

   通过 npm 安装时运行 `dsh plugin --profile <profile> add miopiik-iui@0.3.4`，或启用自定义插件索引后，在 **插件 → Discover** 中添加 [MiOpIIk 索引](https://raw.githubusercontent.com/Chillizu/miopiik-iui/main/dsh-index.json)。
2. 按[宿主补丁指南](docs/UPSTREAM-MARKDOWN-EMBED.md)启用聊天正文渲染。重启目标 DSH Web 进程并刷新浏览器。
3. 打开 **插件 → 已安装 → MiOpIIk IUI**，检查补丁状态并试用预览。

升级时把新版装进同一 profile 后重启。换 DSH 版本时重新生成及校验补丁。卸载时运行 `dsh plugin --profile <profile> remove miopiik-iui`，[恢复原聊天包](docs/UPSTREAM-MARKDOWN-EMBED.md#回滚)，再重启 profile。

## 使用

正文可用 `{{badge:success:已完成}}`，也可以插入 `iui` 围栏。块无法解析或校验失败时显示可读摘要——作者提供的 `fallback`，没有可用摘要时显示中性提示——以及默认收起、可复制的完整原始围栏文本。其他语言的围栏、未闭合围栏、缩进代码与行内代码内的 `<ui>` 和 token 保持字面代码文本。

~~~markdown
```iui
<ui fallback="精简模式只显示名称，完整模式还显示时间。">
  <views label="显示模式">
    <view label="精简"><text text="名称"/></view>
    <view label="完整"><text text="名称和时间"/></view>
  </views>
</ui>
```
~~~

插件页有浏览器本地渲染开关和可选的 `enhancedVisuals` 提示设置，后者默认关闭；开启后会把长示例与完整属性说明注入提示词，常驻章程保持最小。状态、图表和绘图语法见[标记与示例](docs/PROGRAMMABLE-IUI.md)。柱图使用真实零基线，负值向下；环图遇到负值或合计不为正时显示明确提示并保留原始数值，不画环；metric 的 `delta` 只在显式 `tone` 下着色。

## 已知限制

聊天正文依赖版本耦合的宿主补丁。使用原版聊天包时，Markdown 显示原始标记和围栏，插件页仍可预览。模型生成的图文可能出错。历史 `ink-view` 片段以尽力而为的方式只读回放；无法映射的片段显示固定提示，并在默认收起、可复制的披露中保留原始 spec。

## 开发

运行 `npm test`、`npm run check`、`npm run build:check` 和 `npm run icon:check`。修改渲染源码后用 `node tools/build.mjs` 更新浏览器包。参阅[开发工具](docs/DEV-TOOLS.md)、[兼容性](docs/SUPPORT-MATRIX.md)、[迁移](docs/MIGRATION.md)和[发布说明](docs/RELEASE-NOTES.md)。

[MIT 许可证](LICENSE)
