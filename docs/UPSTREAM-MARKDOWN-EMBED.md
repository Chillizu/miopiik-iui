# DSH 聊天正文补丁

IUI 在 DSH 的 `AssistantMarkdown` 文本分支接入。补丁从目标 DSH 已安装的 `@deepseek-ai/dsh-client-ui-chat` 生成，在目标 profile 挂载。已验证的基线是 DSH `0.2.2-rc.1`。

## 生成

先停止正在使用目标 fork 的 DSH Web 进程，再在匹配的 IUI checkout 生成并校验补丁。

```sh
node tools/fork-chat-embeds.mjs
node tools/fork-chat-embeds.mjs --check
```

默认生成到 `upstream/dsh-client-ui-chat-embeds/`。需要手动指定 DSH 安装时，设置 `MIOPIIK_DSH_DIR`。隔离测试时设置 `MIOPIIK_FORK_DIR` 和 `MIOPIIK_FORK_PATCH` 指向临时路径。`--check` 只读。如果找不到 DSH 或 fork，脚本会明确跳过，需确认输出报告一致。

## 挂载

在目标 profile 的 `node_modules/@deepseek-ai` 目录中运行以下命令。确认 `dsh-client-ui-chat.bak` 尚未存在，并把 fork 路径换成绝对路径。

```sh
mv dsh-client-ui-chat dsh-client-ui-chat.bak
ln -s /absolute/path/to/miopiik-iui/upstream/dsh-client-ui-chat-embeds dsh-client-ui-chat
```

重启目标 DSH Web 进程并刷新浏览器，在插件页核对补丁状态。升级 DSH 或 profile 依赖后，检查链接并重新生成对应版本的补丁。

## 回滚

只想暂停显示时，在 **插件 → 已安装 → MiOpIIk IUI** 关闭当前浏览器的渲染开关。

完全回滚时，先停止服务。在目标 profile 的同一目录确认 `dsh-client-ui-chat` 指向 IUI fork，且 `dsh-client-ui-chat.bak` 为原包，再解除链接并恢复备份。

```sh
unlink dsh-client-ui-chat
mv dsh-client-ui-chat.bak dsh-client-ui-chat
```

重启 profile，聊天正文回到原生 Markdown。
