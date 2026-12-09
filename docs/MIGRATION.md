# MiOpIIk IUI 迁移

`miopiik-iui` 原位于 [MiOpIIk 仓库](https://github.com/Chillizu/miopiik)的同名子目录，现可从本仓库根目录安装。历史 Monorepo 标签使用 `miopiik-iui-v…`，独立仓库使用 `v…`。

如果 DSH profile 指向旧的本地 checkout，将其改为新包或本仓库的绝对路径。使用[宿主补丁指南](UPSTREAM-MARKDOWN-EMBED.md)更新 profile 的聊天包链接后重启。历史 `ink-view` Markdown 由渲染器只读适配，现有会话直接打开即可；无法映射的 spec 显示固定中性提示（`这段旧版内容无法完整显示。`），完整原始 spec 保留在默认收起、可复制的「查看原始内容」中，旧 spec 的 `fallback` 字段不作为读者摘要。可用 `node tools/dev/legacy-replay-offline.mjs <会话目录>` 对本机会话日志做只读回放校验，脚本不修改文件，也不依赖运行中的 DSH 服务。
