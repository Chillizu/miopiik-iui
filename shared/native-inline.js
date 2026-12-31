import { iconIndex, lucideSpec, drawIcon } from './icons.js'
export const iconSpec = lucideSpec

// Never put arbitrary Markdown HTML in the host DOM.
export function parseInlineMarks(source) {
  const marks = []
  const token = /<mark>([^<>\r\n]{1,160})<\/mark>|<mi-icon\s+name=["']([\w-]{1,72})["']\s*(?:\/>|><\/mi-icon>)/gu
  for (const m of source.matchAll(token)) {
    if (m[2] && iconIndex(m[2]) === undefined) continue
    marks.push({ start: m.index, end: m.index + m[0].length, text: m[1], icon: m[2] })
    if (marks.length === 80) break
  }
  return marks
}

async function mount(el, name) {
  const spec = await iconSpec(name)
  if (spec) drawIcon(el, spec, el.getAttribute('aria-label') || el.getAttribute('label'))
}

export function inlineFragment(doc, source, marks) {
  const fragment = doc.createDocumentFragment()
  let from = 0
  for (const { start, end, text, icon } of marks) {
    fragment.append(source.slice(from, start))
    const el = doc.createElement(icon ? 'span' : 'mark')
    if (icon) mount(el, icon)
    else {
      el.dataset.miInline = 'mark'
      el.textContent = text
    }
    fragment.append(el)
    from = end
  }
  fragment.append(source.slice(from))
  return fragment
}

export function mountFrameMarks(body) {
  for (const el of body.querySelectorAll('mi-icon,i[data-lucide],span[data-lucide]')) {
    if (!el.closest('pre,code') && !el.hasAttribute('data-mi-inline')) mount(el, el.dataset.lucide || el.getAttribute('name'))
  }
}

export function inlineMarkCss() {
  return `
:where([data-mi-inline=mark]){color:inherit;background:color-mix(in srgb,#f9be20 23%,transparent);border-radius:4px}
:where([data-mi-inline=icon]>svg){width:1.1em;height:1.1em;vertical-align:-.16em;stroke-width:2}
:where(button [data-mi-inline=icon]>svg){display:block;pointer-events:none}
`
}
