# MiOpIIk IUI

**Version 0.5.0** · Stable · [简体中文](https://github.com/Chillizu/miopiik-iui/blob/main/README.zh-CN.md) · [Markup and examples (中文)](https://github.com/Chillizu/miopiik-iui/blob/main/docs/PROGRAMMABLE-IUI.md)

MiOpIIk IUI lets an assistant highlight a few words, draw a diagram or add a working calculator inside a DeepSeek Harness (DSH) Web reply. It works independently of [MiOpIIk Agent](https://github.com/Chillizu/miopiik).

## Try it

> The picnic venue costs $480 and food costs $18 per guest. We expect 6 to 16 people. How many do we need to stay within $60 each? Let me adjust the headcount.

![Example DSH Web reply showing 12 guests paying $58 each against a $60 budget.](https://raw.githubusercontent.com/Chillizu/miopiik-iui/v0.5.0/docs/picnic-en.png)

In this example, moving the slider from 12 guests to 11 raises the cost from $58 to about $61.64 per person, just over budget. The change stays inside that part of the reply.

## Install or upgrade

Use Node.js ≥ 23.6 and a DSH Web profile with the native Markdown fence layer (`^0.3.0-rc.2`). Replace `web` with your profile name if needed.

```sh
dsh plugin --profile web add --save-exact miopiik-iui@0.5.0
```

To upgrade, run the same command in your existing profile. Restart that DSH Web process, refresh the page and check **Plugins → Installed → MiOpIIk IUI** for the fence status. To uninstall, run `dsh plugin --profile web remove miopiik-iui` and restart.

You can also add the [plugin index](https://raw.githubusercontent.com/Chillizu/miopiik-iui/main/dsh-index.json) in Discover, or download the package and checksum file from [GitHub Releases](https://github.com/Chillizu/miopiik-iui/releases/tag/v0.5.0) and run these commands in the download directory.

```sh
sha256sum -c SHA256SUMS.txt
dsh plugin --profile web add ./miopiik-iui-0.5.0.tgz
```

## What's new in 0.5.0

- **Inline marks** add tags, highlights, numbers, icons and progress bars to prose. Plain Markdown works as usual.
- **Visuals and controls** share an `html` fence. Combine native HTML, local CSS, SVG and `mi-*` elements. Inputs and tables follow the DSH theme and text size. Built-in transitions respect reduced motion.
- **Preferences** apply to the profile. Encouragement defaults to balanced and enhanced visual guidance is off by default. The assistant decides when a visual helps and how to lay it out. The display toggle affects this browser only.
- **Compatibility** keeps older `iui` fences readable. The plugin ignores the retired `htmlFirst` setting and teaches one set of HTML extensions.

## Known limitations

Chat HTML disables scripts, network access and form submission. Each fragment has its own local state. Check important figures against the source data. Generated charts and calculations can contain errors.

Inline marks depend on the assistant's Markdown structure in DSH Web. They skip user messages, reasoning, code and links. The original text retains the markup, so other clients and browsers with rendering disabled may show the tags.

## Development

In a [source checkout](https://github.com/Chillizu/miopiik-iui), rebuild the browser bundle with `node tools/build.mjs` after editing the renderer. Run `npm test`, `npm run check`, `npm run build:check`, `npm run icon:check` and `node tools/verify-pack.mjs` to verify the source and package.

[MIT license](https://github.com/Chillizu/miopiik-iui/blob/main/LICENSE)
