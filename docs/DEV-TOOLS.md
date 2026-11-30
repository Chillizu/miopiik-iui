# IUI 开发工具

```sh
npm test
npm run check
npm run build:check
npm run icon:check
```

`shared/markdown-segments.js` 切分 Markdown，`shared/miopiik-ml.js` 解析标记，`shared/iui-ast.js` 校验数据，`renderer.js` 渲染校验后的组件。更新源码后运行 `node tools/build.mjs` 生成 `client.js`。

离线测试可自动使用 Chromium 和已安装的 DSH。用 `CHROMIUM_PATH` 指定浏览器，用 `MIOPIIK_DSH_DIR` 指定宿主安装。[补丁指南](UPSTREAM-MARKDOWN-EMBED.md)说明如何用临时 fork 路径生成和比对补丁。

| 脚本 | 用途 |
|---|---|
| [e2e-playwright.mjs](../tools/e2e-playwright.mjs) | 插件页、预览和显示开关 |
| [e2e-gallery-replay.mjs](../tools/e2e-gallery-replay.mjs) | 已有测试会话中的布局、状态切换和原生 Markdown |
| [e2e-legacy-replay.mjs](../tools/e2e-legacy-replay.mjs) | 历史 `ink-view` 只读回放 |
| [e2e-iui-model.mjs](../tools/e2e-iui-model.mjs) | 独立会话中的真实模型输出 |

浏览器端到端脚本需要本地 DSH Web 与 Playwright，可通过 `MIOPIIK_DSH_BASE_URL`、`MIOPIIK_PROFILE_NODE_MODULES` 和 `MIOPIIK_DSH_HOME` 指向测试环境。离线历史回放可运行 `node tools/dev/legacy-replay-offline.mjs <会话目录>`。
