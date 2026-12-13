# DSH 聊天正文补丁

IUI 在 DSH 的 `AssistantMarkdown` 文本分支接入。补丁从目标 DSH 已安装的 `@deepseek-ai/dsh-client-ui-chat` 生成，在目标 profile 或隔离安装副本挂载。已验证的基线是 DSH `0.2.2-rc.1`（pretty）、`0.2.2-rc.5`、`0.2.3-alpha.4` 与 `0.3.0-rc.1`（minified）。

## 生成

先停止正在使用目标 fork 的 DSH Web 进程，再在匹配的 IUI checkout 生成并校验补丁。

```sh
node tools/fork-chat-embeds.mjs
node tools/fork-chat-embeds.mjs --check
```

默认生成到 `upstream/dsh-client-ui-chat-embeds/`。需要手动指定 DSH 安装时，设置 `MIOPIIK_DSH_DIR`。隔离测试时设置 `MIOPIIK_FORK_DIR` 和 `MIOPIIK_FORK_PATCH` 指向临时路径。`--check` 只读。如果找不到 DSH 或 fork，脚本会明确跳过，需确认输出报告一致。

生成器按版本矩阵适配 `0.2.2-rc.1`（pretty）与 `0.2.2-rc.5`、`0.2.3-alpha.4`、`0.3.0-rc.1`（minified），动态捕获 react/jsx runtime 与 primitives 标识符，只在 `AssistantMarkdown` 的 text 分支替换渲染语句，其余字节保持上游。未知版本、结构不匹配或锚点失配时会明确失败并列出支持清单，不留下半成品。提交的 `patches/chat-markdown-embeds.patch` 是面向 `0.3.0-rc.1` 的锚点上下文补丁，记录 target、生成命令、锚点、原始/替换 snippet 与 sha256，不能直接 `patch -p1`。`node --test test/fork-generator.test.js` 覆盖四种构建的生成、幂等、只读与失败路径。

## 挂载

`0.2.2-rc.1` 可在目标 profile 的 `node_modules/@deepseek-ai` 目录中软链替换。`0.2.2-rc.5` 及之后的官方发布构建（`0.2.3-alpha.4`、`0.3.0-rc.1`）的 profile 级覆盖会被 `dsh-app-boot` 的 `mergeBundlePlugins`/`routeBundlePlugin` 旁路，必须在隔离的 DSH 安装副本内替换该包，把原包留作 `.upstream-bak` 回滚；不要改正在使用的全局安装或运行中的 profile。以下命令用于 profile 级替换，确认 `dsh-client-ui-chat.bak` 尚未存在，并把 fork 路径换成绝对路径。

```sh
mv dsh-client-ui-chat dsh-client-ui-chat.bak
ln -s /absolute/path/to/miopiik-iui/upstream/dsh-client-ui-chat-embeds dsh-client-ui-chat
```

重启目标 DSH Web 进程并刷新浏览器，在插件页核对补丁状态。升级 DSH 或 profile 依赖后，检查链接并重新生成对应版本的补丁。

`0.3.0-rc.1` 起，bundle 行只要在 dependencies 里声明了 `@deepseek-ai/dsh-client-ui-chat`，宿主就固定加载 bundle 自带的那份；profile 里的同名行和软链都不再生效。因此该版本只能在隔离安装副本的 `<install>/node_modules/@deepseek-ai/` 目录内替换包（`mv dsh-client-ui-chat dsh-client-ui-chat.upstream-bak` 后把 fork 软链到原位置），不要再尝试 profile 级覆盖。

`0.3.0-rc.1` 已在隔离安装副本内做过冒烟：启动、聊天内渲染（`iui` 卡片、行内徽章、非 `iui` 围栏与缩进代码保持字面量）、插件页补丁状态与实时预览均正常。

## 卡片两侧的 Markdown

补丁只接管命中的文本片段，卡片两侧仍由原生 `MarkdownText` 渲染。每个文本段都收到 `textInteractionSource`（完成态 `data-text-interaction-source` 在卡片前后都存在）；同一 text block 的所有文本段会收集 CommonMark link reference definition（排除围栏与缩进代码，拒绝 trailing junk 与段落续行，同名以整条消息首个有效定义为准），为缺失定义的段前置不可见定义，使引用式链接即使定义在卡片另一侧也能解析。无卡片的单段消息仍走原生直通 props，思考分支与 `ReasoningRow` 完全交还原生。

## 回滚

只想暂停显示时，在 **插件 → 已安装 → MiOpIIk IUI** 关闭当前浏览器的渲染开关。

完全回滚时，先停止服务。在目标 profile 的同一目录确认 `dsh-client-ui-chat` 指向 IUI fork，且 `dsh-client-ui-chat.bak` 为原包，再解除链接并恢复备份。

```sh
unlink dsh-client-ui-chat
mv dsh-client-ui-chat.bak dsh-client-ui-chat
```

重启 profile，聊天正文回到原生 Markdown。
