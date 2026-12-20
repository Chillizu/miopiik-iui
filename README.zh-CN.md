# MiOpIIk IUI · DSH 聊天里的交互图表

<img src="icon.svg" width="96" alt="MiOpIIk IUI 图标">

**Version 0.4.0**（正式版） · 简体中文 · [English](README.md)

MiOpIIk IUI（`miopiik-iui`）为 DeepSeek Harness（DSH）Web 聊天提供交互图表、表格、图解和状态徽章。你可以在同一条 Markdown 回复里并排核对几个方案，也可以切换条件，直接看到图表随之变化。

如果需要后台任务和对话记忆，参阅 [MiOpIIk Agent](https://github.com/Chillizu/miopiik)。

## 试一个滑块

> 做一个能拖动的字幕偏移对比。A 容忍一帧，B 容忍三帧，含边界。滑动时显示两个方案是否通过。

控件在回复里直接更新。新版根据内容结构选择布局密度，并在部分内容无法渲染时提供文字提示。滑块只影响当前示例，不会修改项目设置。

## 安装

需要提供原生 Markdown 围栏层（`conversation.chat.markdown.fence`）的 DSH Web profile，面向 DSH `0.3.0-rc.2`（`engines.dsh` 要求 `^0.3.0-rc.2`）。

1. 从 [GitHub 发布](https://github.com/Chillizu/miopiik-iui/releases/tag/v0.4.0)下载 `miopiik-iui-0.4.0.tgz` 和 `SHA256SUMS.txt`，校验后安装。

   ```sh
   sha256sum -c SHA256SUMS.txt
   dsh plugin --profile <profile> add ./miopiik-iui-0.4.0.tgz
   ```

   通过 npm 安装时运行 `dsh plugin --profile <profile> add miopiik-iui@0.4.0`，或启用自定义插件索引后，在 **插件 → Discover** 中添加 [MiOpIIk 索引](https://raw.githubusercontent.com/Chillizu/miopiik-iui/main/dsh-index.json)。
2. 重启目标 DSH Web 进程并刷新浏览器。打开 **插件 → 已安装 → MiOpIIk IUI**，检查原生围栏层状态并调整插件设置。

升级时把新版装进同一 profile 后重启。卸载时运行 `dsh plugin --profile <profile> remove miopiik-iui`，再重启 profile。

## 使用

插入 `iui` 围栏即可渲染。块无法解析或校验失败时显示可读摘要——作者提供的 `fallback`，没有可用摘要时显示中性提示——以及默认收起、可复制的完整原始围栏文本。其他语言的围栏保持原生代码块；围栏外的文字使用原生 Markdown。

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

插件页有浏览器本地渲染开关、`encouragement` 鼓励程度设置（克制 / 平衡 / 积极，默认平衡）和可选的 `enhancedVisuals` 提示设置，后者默认关闭；鼓励程度调整常驻章程对模型使用 IUI 的主动程度，开启 `enhancedVisuals` 后会把模式示例（仅供参考、不是固定模板）与完整属性说明注入提示词，常驻章程保持最小。状态、图表和绘图语法见[标记与示例](docs/PROGRAMMABLE-IUI.md)。柱图使用真实零基线，负值向下；环图遇到负值或合计不为正时显示明确提示并保留原始数值，不画环；metric 的 `delta` 只在显式 `tone` 下着色。

## 已知限制

聊天正文使用 DSH 原生 `conversation.chat.markdown.fence` 围栏层。`iui` 围栏之外的文字使用原生 Markdown；围栏外的行内 `{{...}}` token 和裸 `<ui>` 块不会被解释。模型生成的图文可能出错。

## 开发

运行 `npm test`、`npm run check`、`npm run build:check` 和 `npm run icon:check`。修改渲染源码后用 `node tools/build.mjs` 更新浏览器包。IUI 语法见[标记与示例](docs/PROGRAMMABLE-IUI.md)。

[MIT 许可证](LICENSE)
