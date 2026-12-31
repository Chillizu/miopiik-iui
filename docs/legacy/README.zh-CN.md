# MiOpIIk IUI

**Version 0.5.1** · 正式版 · [English](https://github.com/Chillizu/miopiik-iui/blob/main/README.md) · [标记与示例](https://github.com/Chillizu/miopiik-iui/blob/main/docs/PROGRAMMABLE-IUI.md)

MiOpIIk IUI 让助手在 DeepSeek Harness（DSH）Web 的同一条回复里，用文字讲结论、用行内标签标出重点，还能画出让你动手试的图。它可以独立安装，无需 [MiOpIIk Agent](https://github.com/Chillizu/miopiik)。

## 试一试

> 野餐包场 480 元，另收每人 18 元。可能来 6 到 16 人，至少几个人能把人均费用控制在 60 元以内？我想拖动人数看看。

![DSH Web 示例。12 人时人均 58 元，低于 60 元预算。](https://raw.githubusercontent.com/Chillizu/miopiik-iui/v0.5.0/docs/picnic-zh.png)

上图是一个示例回复。在聊天里把人数从 12 调到 11，人均费用就会从 58 元升到约 61.64 元，超过预算。操作只影响当前片段。

## 安装与升级

需要 Node.js ≥ 23.6 和支持原生 Markdown 围栏的 DSH Web（`^0.3.0-rc.2 || 0.4.0-rc.1 || 0.4.0-rc.2`）。下例安装到 `web`，使用其他 profile 时替换名称。

**DSH 0.4.0-rc.2** 请在本仓库根目录打包安装。npm 已发布的 0.5.1 对 DSH 0.4 只声明了 rc.1。

```sh
npm pack
dsh plugin --profile web add ./miopiik-iui-0.5.1.tgz
```

**DSH 0.3.x 和 0.4.0-rc.1** 可直接使用 npm 发布包。

```sh
dsh plugin --profile web add --save-exact miopiik-iui@0.5.1
```

升级时在原 profile 运行同一命令。重启对应的 DSH Web 进程并刷新页面，在 **插件 → 已安装 → MiOpIIk IUI** 检查围栏状态。卸载用 `dsh plugin --profile web remove miopiik-iui`，再重启。

也可在 Discover 添加[插件索引](https://raw.githubusercontent.com/Chillizu/miopiik-iui/main/dsh-index.json)，或从 npm 下载压缩包后在本地安装。

```sh
npm pack miopiik-iui@0.5.1
dsh plugin --profile web add ./miopiik-iui-0.5.1.tgz
```

## 0.5.0 的变化

- **行内标记**可在句子里展示标签、高亮、数字、图标和进度。正文仍可只用 Markdown。
- **图文与交互**使用 `html` 围栏。HTML、局部 CSS、SVG 和 `mi-*` 元素可以混排。控件与表格跟随 DSH 主题和字号，预设动画遵循系统的减少动态效果偏好。
- **生成偏好**按 profile 生效。IUI 鼓励程度默认为「平衡」，增强视觉构思默认关闭。插件只提供引导，模型自行决定是否配图和如何排版。显示开关仅影响当前浏览器。
- **兼容性**保留旧版 `iui` 围栏，忽略旧配置 `htmlFirst`。新消息只需学习一套 HTML 扩展。

## 本地构建中的图标

在 Markdown 正文或 HTML 中写 `<mi-icon name="map-pin"></mi-icon>`，HTML 也支持 `<i data-lucide="map-pin"></i>`。图标跟随当前文字颜色，纯图标按钮请设置 `aria-label`。内置 Lucide 1.98.0，首次使用在本地解压。图标数据与 Lucide 和 Feather 授权声明位于 `shared/lucide-data.js`，随客户端打包。

## 已知限制

聊天 HTML 禁用脚本、联网和表单提交。每个片段有独立的本地状态。模型可能算错或漏画数据，请核对关键数字。

行内标记依赖 DSH Web 的助手正文结构，跳过用户消息、思考、代码和链接。原始会话保留标记，关闭插件或换用其他客户端时可能看到源码。

## 开发

在[源码仓库](https://github.com/Chillizu/miopiik-iui)修改渲染代码后运行 `node tools/build.mjs`。用 `npm test`、`npm run check`、`npm run build:check`、`npm run icon:check` 和 `node tools/verify-pack.mjs` 验证源码与安装包。

[MIT 许可证](https://github.com/Chillizu/miopiik-iui/blob/main/LICENSE)
