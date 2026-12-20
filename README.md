# MiOpIIk IUI for DeepSeek Harness

<img src="icon.svg" width="96" alt="MiOpIIk IUI icon">

**Version 0.4.0** (stable) · English · [简体中文](README.zh-CN.md)

MiOpIIk IUI (`miopiik-iui`) adds interactive charts, tables, diagrams, and status badges to DeepSeek Harness (DSH) Web chat. For example, compare plans side by side in a table or change an assumption and see the chart update inside the same Markdown reply.

For background tasks and conversation memory, see [MiOpIIk Agent](https://github.com/Chillizu/miopiik).

## Try a slider

> Show a slider for subtitle drift. A tolerates one frame and B tolerates three, both inclusive. Update both pass indicators as I drag.

Controls update within the reply. IUI now chooses layout density from the document structure and provides a text notice when content cannot render. The slider only changes this example and leaves project settings alone.

## Install

Use a DSH Web profile with the native Markdown fence layer (`conversation.chat.markdown.fence`), targeting DSH `0.3.0-rc.2` (`engines.dsh` requires `^0.3.0-rc.2`).

1. Download `miopiik-iui-0.4.0.tgz` and `SHA256SUMS.txt` from the [GitHub release](https://github.com/Chillizu/miopiik-iui/releases/tag/v0.4.0). Verify the checksum before installing the tarball.

   ```sh
   sha256sum -c SHA256SUMS.txt
   dsh plugin --profile <profile> add ./miopiik-iui-0.4.0.tgz
   ```

   For npm, run `dsh plugin --profile <profile> add miopiik-iui@0.4.0`, or add the [MiOpIIk index](https://raw.githubusercontent.com/Chillizu/miopiik-iui/main/dsh-index.json) under **Plugins → Discover** after enabling custom plugin indexes.
2. Restart the target DSH Web process and reload the browser. Open **Plugins → Installed → MiOpIIk IUI** to check the native layer status and adjust the plugin settings.

To upgrade, install the new package in the same profile and restart it. To uninstall, run `dsh plugin --profile <profile> remove miopiik-iui` and restart the profile.

## Use

Insert an `iui` fence. A block that cannot be parsed or validated shows a readable summary — the author's `fallback`, or a neutral notice if none is usable — plus the complete original fence in a collapsible, copyable disclosure. Other language fences stay native code blocks; text outside a fence uses native Markdown.

~~~markdown
```iui
<ui fallback="Compact shows only the name. Full shows the name and time.">
  <views label="Display">
    <view label="Compact"><text text="Name"/></view>
    <view label="Full"><text text="Name and time"/></view>
  </views>
</ui>
```
~~~

The plugin page has a browser-local rendering switch, an `encouragement` setting (`restrained` / `balanced` / `eager`, default `balanced`) that adjusts how often the model is prompted to use IUI, and the optional `enhancedVisuals` prompt setting, which defaults to off; enabling it injects pattern examples (references, not fixed templates) and the full property reference into the prompt, while the always-on charter stays minimal. See the [markup and examples](docs/PROGRAMMABLE-IUI.md) for local state, charts, and drawing. Bar charts use a real zero baseline and keep negative values below it. A donut chart with negative values or a non-positive total shows an explicit notice with the original numbers instead of a ring. A metric `delta` stays neutral unless an explicit `tone` gives it meaning.

## Known limitations

Chat rendering uses DSH's native `conversation.chat.markdown.fence` layer. Text outside an `iui` fence uses native Markdown; inline `{{...}}` tokens and bare `<ui>` blocks outside a fence are not interpreted. Model-generated visual content can contain errors.

## Development

Run `npm test`, `npm run check`, `npm run build:check`, and `npm run icon:check`. After editing renderer sources, rebuild with `node tools/build.mjs`. See the [markup and examples](docs/PROGRAMMABLE-IUI.md) for the IUI syntax.

[MIT License](LICENSE)
