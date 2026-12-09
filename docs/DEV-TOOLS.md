# 开发 / 验收脚本说明

`npm test` 仅执行离线单元测试与结构检查，无需安装 DSH、启动 Web 服务、准备真实会话日志或安装 Playwright。本文列出的开发与端到端验收脚本需配合本机真实 DSH 环境运行，不纳入 `npm test` 与 CI。

## 1. 离线自检命令（干净 clone 可直接执行）

```sh
npm test                 # node --test
npm run check            # node tools/check-release.mjs（真实 npm pack + 解包校验，输出 JSON 报告）
npm run build:check      # node tools/build.mjs --check（校验生成物 client.js 与源码同步）
npm run icon:check       # node tools/icon-check.mjs（根 icon.svg 静态检查）
```

`test/browser/renderer.browser.test.js` 在本机存在 Chromium 时执行真实 DOM 渲染断言；未安装 Chromium 时自动 `test.skip`。

## 2. 环境变量（默认值基于 `os.homedir()`）

| 变量 | 用途 | 默认 |
|---|---|---|
| `MIOPIIK_DSH_HOME` | DSH 用户目录 | `~/.dsh` |
| `MIOPIIK_DSH_DIR` | DSH 安装根目录（用于读取上游 `dsh-client-ui-chat`） | 依次探测 `~/.npm-global/lib/node_modules/@deepseek-ai/dsh` 等常见全局 npm 前缀 |
| `MIOPIIK_UPSTREAM_DIR` | 直接指定 `dsh-client-ui-chat` 包目录（测试夹具/官方解包/隔离安装；仍禁止指向本仓库） | 未设置时从 `MIOPIIK_DSH_DIR` 解析 |
| `MIOPIIK_FORK_DIR` / `MIOPIIK_FORK_PATCH` | fork 与补丁生成位置（回归/多版本验证指到临时目录） | `upstream/dsh-client-ui-chat-embeds/`、`patches/chat-markdown-embeds.patch` |
| `MIOPIIK_PROFILE_NODE_MODULES` | profile 依赖目录（用于加载 Playwright 等） | `$MIOPIIK_DSH_HOME/profiles/web/node_modules` |
| `MIOPIIK_PLAYWRIGHT_DIR` | 只读加载 Playwright 模块本体的 `node_modules` | `$MIOPIIK_DSH_HOME/profiles/web/node_modules` |
| `MIOPIIK_DSH_SESSIONS_DIR` | 工作区的会话日志目录 | `$MIOPIIK_DSH_HOME/sessions`（回放或 benchmark 脚本通常需指向具体的 `.../sessions/<workspace-dir>`） |
| `MIOPIIK_CHROMIUM` / `CHROMIUM_PATH` | 本地 Chromium 可执行文件路径 | `/usr/bin/chromium` |
| `MIOPIIK_DSH_BASE_URL` | 本地 DSH Web 地址 | `http://127.0.0.1:3080` |
| `DSH_BIN` | `install-plugin.mjs` 调用的 `dsh` 可执行文件 | `dsh`（从 `PATH` 解析） |
| `MIOPIIK_ICON_ORIGINAL` | 设计原稿路径（用于只读逐字节比对） | `~/Downloads/DSH Plugin icons/Organized/IUI.svg`（不存在时跳过比对） |

## 3. fork 补丁生成器

`tools/fork-chat-embeds.mjs` 用于生成聊天内联渲染所需的本地 `ui-chat` fork：

```sh
node tools/fork-chat-embeds.mjs --check   # 只读校验，不创建或删除任何文件
node tools/fork-chat-embeds.mjs           # 生成或更新 fork（需已安装 DSH）
```

支持的上游版本与构建格式（版本从上游 `package.json` 读取；未知版本直接失败并列出支持清单，绝不产出半成品）：

| `@deepseek-ai/dsh-client-ui-chat` | 构建格式 | 用途 |
|---|---|---|
| `0.2.2-rc.1` | pretty（本机全局 DSH 基线） | 本地回归、现有 `--check` 链路 |
| `0.2.2-rc.5` | minified（官方发布包） | 目标版本验证 |
| `0.2.3-alpha.4` | minified（官方发布包，committed patch 的 target） | 目标版本验证、[发布说明](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.3-alpha.4) |

- 生成器不写死宿主标识符：react alias、jsx runtime alias、primitives 绑定名（minified 版本为 `_deepseek_ai_dsh_client_ui_primitives_client`）与 jsx 调用形状都从上游源码捕获；只替换 `AssistantMarkdown` 的 text 分支渲染语句，`case` 标签、`break` 与 reasoning 分支保持上游字节。
- 生成流程：先做结构/版本检查，再在内存中拼接并做 `vm` 语法校验，随后在同分区临时目录生成 fork + `node_modules` 依赖软链，全部通过后才原子替换目标目录。任何失败只删除临时目录，既有 fork/补丁/依赖链接保持原样。`--check` 只读（不创建/删除文件，也不重建链接）。
- 生成模式需要可解析的 DSH 安装目录（找不到时可用 `MIOPIIK_DSH_DIR` 指定），或用 `MIOPIIK_UPSTREAM_DIR` 直接指向 `dsh-client-ui-chat` 包目录（隔离安装、官方解包目录均可；仍禁止指向本仓库）。
- committed 补丁只写 `0.2.3-alpha.4` target（或显式设置 `MIOPIIK_FORK_PATCH` 时）；本地 rc.1 回归重建不会覆盖 [patches/chat-markdown-embeds.patch](../patches/chat-markdown-embeds.patch)。minified 构建是单行 ~500KB，无法给出可读的整行 unified diff，因此补丁为**锚点上下文补丁**：文件头记录 target/生成命令/捕获的宿主标识符，正文给出精确锚点、原始 snippet、替换 snippet 与 reasoning sha256；它由生成器重建，不能直接 `patch -p1`。
- 请仅在无运行中任务加载目标 fork 时执行生成/替换，并按 [UPSTREAM-MARKDOWN-EMBED.md](UPSTREAM-MARKDOWN-EMBED.md) 的说明备份与重启。`node --test test/fork-generator.test.js` 覆盖 3 种构建格式、幂等/只读、unsupported 明确失败与原子保护；官方包集成测试在 `.dsh/tmp/pkgs` 存在时执行、否则跳过。

## 4. 本地端到端验收脚本（需运行中的 DSH Web + Playwright）

以下脚本从 profile 的 `node_modules` 加载 Playwright，从本机 `dsh-web` 日志读取登录 token，在隔离浏览器上下文中执行验证，且不会向既有主会话发送测试消息。前置条件见 [IUI-V1-RELEASE-CANDIDATE.md](IUI-V1-RELEASE-CANDIDATE.md)。

| 脚本 | 用途 |
|---|---|
| `tools/e2e-playwright.mjs` | 验证独立 IUI 插件页、设置页、实时预览与浏览器本地开关 |
| `tools/e2e-gallery-replay.mjs` | 只读回放画廊会话，验证三展区渲染、本地状态切换与原生思考折叠 |
| `tools/e2e-legacy-replay.mjs` | 只读回放包含旧 `ink-view` 围栏的历史会话（验证 legacy adapter） |
| `tools/e2e-iui-user-sessions.mjs` | 只读回放两条授权会话并验证全宽排版 |
| `tools/e2e-iui-model.mjs` | 在新建独立空会话中验证模型输出 `iui` 围栏 |
| `tools/e2e-dual-settings.mjs` | 验证 Agent 与 IUI 双插件同装时的插件页与设置页 |
| `tools/e2e-markdown-compat.mjs` | **隔离环境**（目标 DSH 版本 + 假模型）验证 MIO-57/66：卡片两侧 `textInteractionSource`、跨卡片引用式链接、流式/完成态、fallback 降级 |
| `tools/mock-openai-provider.mjs` | 上面脚本使用的确定性 OpenAI 兼容 SSE 假模型（mixed/fallback 场景，chunk 间隔可调） |
| `tools/e2e-iui.mjs` | 早期 IUI 冒烟脚本（历史归档） |

`tools/bench-formats.mjs` 与 `tools/analyze-bench.mjs` 用于对比模型输出格式（需将 `MIOPIIK_DSH_SESSIONS_DIR` 指向目标工作区会话目录，并在新建测试会话中运行）。

### 4.1 隔离目标版本验收（MIO-57 / MIO-66）

目标版本（`0.2.2-rc.5` / `0.2.3-alpha.4`）的浏览器验收不需要、也不应使用正在运行的 3080 实例：在仓库内准备隔离 DSH 安装与独立 `DSH_HOME`，用假模型产生确定性流式正文，再用系统 Chromium 断言。实测流程（端口/路径按实际调整）：

```sh
# 1) 假模型（先 reasoning_content 再 content，55ms/块）
node tools/mock-openai-provider.mjs --port 3092

# 2) 隔离 DSH（安装目录与 DSH_HOME 都在仓库 scratch 内）
DSH_HOME=$PWD/.dsh/tmp/iso/home-alpha4 MOCK_API_KEY=dummy-mock-key \
  $PWD/.dsh/tmp/hostpatch/iso-alpha4/node_modules/.bin/dsh --profile web --port 3091 --no-open

# 3) 真实浏览器断言：30 项；卡片两侧属性/链接/流式/降级
node tools/e2e-markdown-compat.mjs --base http://127.0.0.1:3091 \
  --log .dsh/tmp/iso/logs/dsh-alpha4.log --install .dsh/tmp/hostpatch/iso-alpha4 \
  --profile .dsh/tmp/iso/home-alpha4/profiles/web --out .dsh/tmp/iso/evidence --label alpha4
```

- 隔离 profile 需要启用 `@deepseek-ai/dsh-llm-pi-ai` 的 `mock` 路由（`api: openai-completions`、`baseURL: http://127.0.0.1:3092/v1`、`apiKeyEnv: MOCK_API_KEY`、`models: [mock-stream-1]`），并把默认模型指向它。
- **环境偏差**：在 `0.2.2-rc.5` / `0.2.3-alpha.4` 上，profile 级 `node_modules/@deepseek-ai/dsh-client-ui-chat` 覆盖会被 `dsh-app-boot` 的 `mergeBundlePlugins`/`routeBundlePlugin` 旁路；要让 fork 生效需在**隔离安装的副本**内替换该包（把原包留作 `.upstream-bak` 回滚），不要动正在使用的全局安装或 3080 profile。
- 结果写 `--out` 下的 JSON/PNG；只有隔离端口、隔离 `DSH_HOME`、假模型与只读 Playwright 模块，不读取用户配置/凭据。该脚本不纳入 `npm test`/CI。

跨平台同题的样本、定性标准和缺陷归纳见 [IUI 表达验收](EXPRESSION-ACCEPTANCE.md)。

## 5. 离线历史会话回放统计

```sh
node tools/dev/legacy-replay-offline.mjs ~/.dsh/sessions/<workspace-dir>
```

该脚本只读解压指定目录下的 `*.jsonl.zstd` 会话日志，提取历史 ```ink-view 围栏，依次通过 `shared/markdown-segments.js`、`shared/legacy-widgets.js` 与 `shared/iui-ast.js` 执行只读映射与校验，并输出统计 JSON。脚本不修改任何文件，也不依赖运行中的 DSH 服务。
