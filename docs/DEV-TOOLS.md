# IUI 开发工具

```sh
npm test
npm run check
npm run build:check
npm run icon:check
```

`shared/markdown-segments.js` 切分 Markdown，`shared/miopiik-ml.js` 解析标记，`shared/iui-ast.js` 校验数据，`renderer.js` 渲染校验后的组件。`shared/inline-tokens.js` 是行内 token 的唯一词法与映射入口。`examples.js` 存放只在 `enhancedVisuals` 开启时随按需层注入的长示例，常驻章程保持在 `index.js` 中最小。更新源码后运行 `node tools/build.mjs` 生成 `client.js`。

离线测试可自动使用 Chromium 和已安装的 DSH。用 `CHROMIUM_PATH` 指定浏览器，用 `MIOPIIK_DSH_DIR` 指定宿主安装。[补丁指南](UPSTREAM-MARKDOWN-EMBED.md)说明如何用临时 fork 路径生成和比对补丁。

| 脚本 | 用途 |
|---|---|
| [e2e-playwright.mjs](../tools/e2e-playwright.mjs) | 插件页、预览和显示开关 |
| [e2e-gallery-replay.mjs](../tools/e2e-gallery-replay.mjs) | 已有测试会话中的布局、状态切换和原生 Markdown |
| [e2e-legacy-replay.mjs](../tools/e2e-legacy-replay.mjs) | 历史 `ink-view` 只读回放 |
| [e2e-iui-model.mjs](../tools/e2e-iui-model.mjs) | 独立会话中的真实模型输出 |
| [e2e-gallery-responsive.mjs](../tools/e2e-gallery-responsive.mjs) | 360/420/1280 像素下的 grid/row 折叠、表格横向滚动与触摸目标 |
| [e2e-markdown-compat.mjs](../tools/e2e-markdown-compat.mjs) | 隔离环境验证卡片两侧 `textInteractionSource`、跨卡片引用式链接、流式定稿与降级 |

浏览器端到端脚本需要本地 DSH Web 与 Playwright，可通过 `MIOPIIK_DSH_BASE_URL`、`MIOPIIK_PROFILE_NODE_MODULES` 和 `MIOPIIK_DSH_HOME` 指向测试环境。离线历史回放可运行 `node tools/dev/legacy-replay-offline.mjs <会话目录>`。

`node --test test/fork-generator.test.js` 覆盖 `0.2.2-rc.1`、`0.2.2-rc.5`、`0.2.3-alpha.4`、`0.3.0-rc.1` 四种构建的生成、幂等与只读校验；未知版本或锚点失配时生成器明确失败，不留下半成品。固定钟点与提前量验收见 [FIXED-MOMENTS-ACCEPTANCE.md](FIXED-MOMENTS-ACCEPTANCE.md)，提示分层与表达时机见 [EXPRESSION-TIMING.md](EXPRESSION-TIMING.md)。
