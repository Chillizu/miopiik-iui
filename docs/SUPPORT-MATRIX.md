# MiOpIIk IUI 兼容性

| 项目 | 支持范围 |
|---|---|
| 发布渠道 | GitHub、npm 与 DSH Discover `0.3.4` |
| 运行环境 | DSH Web `0.2.2-rc.1`（pretty）、`0.2.2-rc.5`、`0.2.3-alpha.4` 与 `0.3.0-rc.1`（minified）验证基线，Node.js ≥ 23.6 |
| 正文渲染 | 需要[实验性 chat 包补丁](UPSTREAM-MARKDOWN-EMBED.md)。原版聊天包保留 Markdown 字面文本，插件页可预览 |
| 代码区域 | 非 `iui` 围栏、未闭合围栏、4 空格缩进代码与行内代码内的 `<ui>` 和 token 保持代码文本 |
| 图表语义 | 柱图使用真实零基线，负值向下；环图遇负值或零总量显示明确提示并保留原始数值；metric `delta` 仅在显式 `tone` 时着色 |
| 窄屏布局 | 360/420 像素下 grid/row 折叠到 ≤2 列；宽表真实溢出后显示横滑提示，容器可聚焦并支持方向键/Home/End |
| 降级显示 | 无法解析或校验失败时显示 `fallback` 摘要（无可用摘要时为中性提示）与默认收起的完整原文（可复制）；无法映射的旧 `ink-view` spec 显示固定提示并保留原始 spec |
| 客户端状态 | 交互仅作用于当前片段，渲染开关保存在当前浏览器 |
| 历史内容 | `ink-view` 只读回放，无法映射时保留原文 |

换 DSH 版本时，用新安装生成补丁并检查聊天流式显示、定稿和切换。`0.2.2-rc.5` 及之后的官方发布构建（`0.2.3-alpha.4`、`0.3.0-rc.1`）的 profile 级覆盖会被宿主 bundle 旁路，需在隔离安装副本内替换包。当前验证覆盖上述 DSH 基线，模型输出仍需核对事实和图文一致性。固定钟点与提前量验收见 [FIXED-MOMENTS-ACCEPTANCE.md](FIXED-MOMENTS-ACCEPTANCE.md)，提示分层与表达时机见 [EXPRESSION-TIMING.md](EXPRESSION-TIMING.md)。
