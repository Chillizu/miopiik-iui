# MiOpIIk IUI

**Version 0.6.1** · Stable · [简体中文](https://github.com/Chillizu/miopiik-iui/blob/main/README.zh-CN.md)

Explore interactive diagrams inside DSH Web replies and ask follow-up questions about your selections. For example, move the departure slider to compare how much of each festival set you would miss. Simple answers can stay in Markdown.

![Two festival stages with an adjustable departure time](https://raw.githubusercontent.com/Chillizu/miopiik-iui/v0.6.1/docs/festival.png)

## Install or upgrade

Requires **DSH Web 0.4.0-rc.1 or 0.4.0-rc.2** and Node.js ≥ 23.6. Review the compatibility and privacy notes below. Download the archive from the [GitHub release](https://github.com/Chillizu/miopiik-iui/releases/tag/v0.6.1) and run this command in the download directory. Replace web with your profile name.

```sh
dsh plugin --profile web add ./miopiik-iui-0.6.1.tgz
```

Restart the corresponding DSH Web process and refresh the page. Check **Plugins → Installed → MiOpIIk IUI** for the version and settings. To uninstall, run `dsh plugin --profile web remove miopiik-iui` and restart.

**Breaking changes** — Only html fences render in 0.6. Old iui and iui-js fences display as code. Legacy expressions, chart components and bindings no longer work. Your original messages stay intact. Keep the old environment and exports if you rely on past interactions. The [offline migration tool](https://github.com/Chillizu/miopiik-iui/blob/v0.6.1/tools/migrate-iui.mjs) works on exported Markdown copies. Run `node tools/migrate-iui.mjs input.md output.md` in a source checkout. Review flagged blocks manually.

## Export older IUI replies

In plugin settings open **迁移旧版 IUI** and select **扫描并转换**. The host scans accessible sessions on demand. Download a Markdown copy of matched assistant replies with a review report. The export may contain sensitive text. Original messages and their appearance stay unchanged. No model calls or script execution are involved.

## Interaction, privacy and known limitations

- Combine HTML, CSS, SVG, Canvas and native JavaScript. Controls follow the DSH theme. Lucide icons load locally.
- Static HTML renders automatically. JavaScript requires a click on Run JS. **Review the source and run only trusted code.** An opaque-origin iframe restricts external resources and connections. Browser isolation cannot guarantee zero network access or prevent hangs. Keep sensitive information out of panels.
- **Automatic state references are on by default.** After interaction, control values, recent actions, visible feedback and panel-provided data can accompany your next message to the model and remain in logs. Preview the current state, remove the reference to skip one turn or disable automatic references in plugin settings.
- Copying and filling an empty draft require separate confirmation. The plugin cannot send messages on your behalf. A file button can open a workspace location in the sidebar.

[API and isolation notes](https://github.com/Chillizu/miopiik-iui/tree/v0.6.1/tools/script-lab) · [Discover index](https://raw.githubusercontent.com/Chillizu/miopiik-iui/main/dsh-index.json) · [MIT](LICENSE)
