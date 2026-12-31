import { iconIndex, lucideSpec, drawIcon } from './icons.js'
export { drawIcon } from './icons.js'
/** A small shared vocabulary. No HTML parser or model-provided attributes enter the chat DOM. */
const CIRCLE = 'M8 1.7a6.3 6.3 0 1 0 0 12.6A6.3 6.3 0 1 0 8 1.7Z'
const PATHS = {
  clock: CIRCLE + 'M8 4.3V8l2.5 1.5',
  check: 'M2.5 8.2l3.6 3.6L13.6 4',
  alert: 'M7 2.7a1.15 1.15 0 0 1 2 0l5.2 9.4a1.1 1.1 0 0 1-1 1.6H2.8a1.1 1.1 0 0 1-1-1.6ZM8 6v3m0 2.2v.1',
  info: CIRCLE + 'M7.4 7.3H8v4m0-6.6v.1',
  dot: 'M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5Z',
  'arrow-right': 'M2 8h12m-5-5 5 5-5 5',
  spark: 'M7 2Q6 7 1.5 8.5 6 9.5 7 14q1-4.5 5.5-5.5Q8 7 7 2ZM13 1v4m-2-2h4',
  chart: 'M2 2v12h12M5 11V8m4 3V3m4 8V6',
  layers: 'm8 1.8 6.5 3.3L8 8.4 1.5 5.1ZM1.5 8 8 11.3 14.5 8m-13 3L8 14.3l6.5-3.3',
  shield: 'M8 1.4 14 4c0 5.2-1.8 8.5-6 10.5C3.8 12.5 2 9.2 2 4ZM5.5 7.8l1.7 1.7 3.4-3.4',
  inbox: 'M1.5 9 4 3h8l2.5 6v4H1.5ZM2 9h3.5l1 1.6h3L10.5 9H14',
  calendar: 'M2 3.5h12v10H2ZM5 2v3m6-3v3M2 7h12',
  star: 'm8 1.4 2.1 4.2 4.6.7-3.3 3.2.8 4.6L8 12l-4.2 2.1.8-4.6-3.3-3.2 4.6-.7Z',
  flag: 'M3 14V2q2-1 5 0t5 0v7q-2 1-5 0T3 9',
  pin: 'M13 6.4C13 10 8 14.5 8 14.5S3 10 3 6.4a5 5 0 1 1 10 0ZM8 4.7a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 1 0 0-3.4Z',
  x: 'm3.5 3.5 9 9m0-9-9 9',
  drop: 'M8 1.4C6 4.6 3 7 3 10a5 5 0 0 0 10 0C13 7 10 4.6 8 1.4ZM5.7 10a2.4 2.4 0 0 0 1.5 2.1',
  bean: 'M4 4C9-1 18 4 12 12S-2 10 4 4ZM12 3Q8 5 8 8T4 13',
  milk: 'M3 6l3-3V1.5h5V3l2 3v8H3ZM3 6h10M6 3h5M9 14V6l2-3M5 9h2',
  leaf: 'M3 12C-1 3 9 5 14 1.7c.4 9-4 13.6-11 10.3ZM1.6 14.4 10 7',
  bolt: 'M9 1 2.7 9H7l-.5 6 6.8-8H9Z',
  sun: 'M11.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1m8 8 1 1M3 13l1-1m8-8 1-1',
  moon: 'M14 10A6.3 6.3 0 0 1 6 2a6.3 6.3 0 1 0 8 8Z',
}

export async function iconSpec(name) {
  const spec = await lucideSpec(name)
  if (spec) return spec
  if (typeof name === 'string' && Object.hasOwn(PATHS, name)) return [16, [['path', { d: PATHS[name] }]]]
}

function mountIcon(el, name, label) {
  iconSpec(name).then(spec => {
    if (spec) drawIcon(el, spec, label)
  })
}
const TONES = {
  neutral: 'var(--mi-ink)',
  success: 'var(--mi-success,var(--dsw-alias-state-success-primary,#22a566))',
  warn: 'var(--mi-warn,var(--dsw-alias-state-warn-primary,#e49617))',
  danger: 'var(--mi-danger,var(--dsw-alias-state-error-primary,#e2494f))',
  brand: 'var(--mi-accent,var(--dsw-alias-brand-primary,#4176e6))',
  blue: 'var(--mi-business,var(--dsw-static-deepseek-500,#4176e6))',
  purple: '#9668dc',
  pink: '#d75193',
  teal: '#149f9a',
}
const ALIASES = { green: 'success', orange: 'warn', warning: 'warn', yellow: 'warn', red: 'danger', gray: 'neutral', info: 'blue', business: 'blue' }
const ATTRS = {
  'mi-tag': ['shape'], mark: [], 'mi-number': [],
  'mi-icon': ['name', 'label', 'aria-label'], 'mi-meter': ['value'],
}

function spec(name, attrs, text) {
  const tone = Object.hasOwn(ALIASES, attrs.tone) ? ALIASES[attrs.tone] : attrs.tone
  if (tone !== undefined && !Object.hasOwn(TONES, tone)) return
  if (name === 'mi-icon') {
    const label = attrs.label ?? attrs['aria-label']
    if ((iconIndex(attrs.name) === undefined && !Object.hasOwn(PATHS, attrs.name)) || (label && label.length > 48)) return
    return { kind: 'icon', name: attrs.name, label, tone, text }
  }
  if (name === 'mi-meter') {
    if (!/^\d{1,3}(?:\.\d{1,2})?%?$/u.test(attrs.value)) return
    const value = parseFloat(attrs.value)
    if (value <= 100 && (!text.trim() || text.trim() === value + '%')) return { kind: 'meter', value, tone: tone ?? 'blue', text }
    return
  }
  if (!text.trim() || (attrs.shape && !['tag', 'pill', 'box'].includes(attrs.shape))) return
  return { kind: name === 'mark' ? 'mark' : name.slice(3), text, tone, shape: attrs.shape }
}

// Plain text only. A malformed or unrecognized token stays visible, including its delimiters.
export function parseInlineMarks(source) {
  if (!source.includes('<mi-') && !source.includes('<mark')) return []
  const token = /<(mi-tag|mark|mi-icon|mi-meter|mi-number)(?=[\t />])([^<>\r\n]{0,192}?)(?:\/>|>([^<>\r\n]{0,160})<\/\1>)/gu
  const attr = /[ \t]+([a-z-]+)[ \t]*=[ \t]*(?:"([^"]+)"|'([^']+)'|“([^”]+)”|‘([^’]+)’|([\w.%-]+))/uy
  const matches = []
  next: for (const match of source.matchAll(token)) {
    const [, name, raw, text = ''] = match
    const attrs = Object.create(null)
    const input = raw.trimEnd()
    attr.lastIndex = 0
    while (attr.lastIndex < input.length) {
      const item = attr.exec(input)
      if (!item || (item[1] !== 'tone' && !ATTRS[name].includes(item[1])) || Object.hasOwn(attrs, item[1])) continue next
      attrs[item[1]] = item[2] ?? item[3] ?? item[4] ?? item[5] ?? item[6]
    }
    const mark = spec(name, attrs, text)
    if (mark) matches.push({ start: match.index, end: match.index + match[0].length, mark })
    if (matches.length === 80) break
  }
  return matches
}

// A model may already have written the exact reading next to its bar.
function hasReading(value, before, after) {
  const left = /(?:^|[^\d.])(\d{1,3}(?:\.\d{1,2})?)\s*[%％]\s*$/u.exec(before)
  const right = /^\s*(\d{1,3}(?:\.\d{1,2})?)\s*[%％]/u.exec(after)
  return Number(left?.[1]) === value || Number(right?.[1]) === value
}

function paint(el, mark, reading = false) {
  const doc = el.ownerDocument
  el.dataset.miInline = mark.kind
  if (mark.tone) el.dataset.miTone = mark.tone
  if (mark.shape) el.dataset.miShape = mark.shape
  if (mark.kind === 'tag' && mark.text.length > 12) el.dataset.miWrap = ''
  if (mark.kind === 'icon') {
    mountIcon(el, mark.name, mark.label)
  } else if (mark.kind === 'meter') {
    const rail = doc.createElement('span')
    rail.setAttribute('aria-hidden', 'true')
    rail.style.setProperty('--mi-fill', mark.value + '%')
    el.prepend(rail)
    if (!mark.text.trim()) {
      if (!reading) el.append(mark.value + '%')
      else el.dataset.miBarOnly = ''
    }
  }
}

export function inlineFragment(doc, source, marks) {
  const fragment = doc.createDocumentFragment()
  let from = 0
  for (const { start, end, mark } of marks) {
    if (start > from) fragment.append(source.slice(from, start))
    const el = doc.createElement(mark.kind === 'mark' ? 'mark' : 'span')
    if (mark.text) el.textContent = mark.text
    paint(el, mark, mark.kind === 'meter' && hasReading(mark.value, source.slice(Math.max(0, start - 24), start), source.slice(end, end + 24)))
    fragment.append(el)
    from = end
  }
  if (from < source.length) fragment.append(source.slice(from))
  return fragment
}

/** Enhance in place in srcdoc. Preserve local CSS and descendants (including mi-value). */
export function mountFrameMarks(body) {
  for (const el of body.querySelectorAll('mi-tag,mark,mi-icon,mi-meter,mi-number,i[data-lucide],span[data-lucide]')) {
    if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml' || el.closest('pre,code') || el.hasAttribute('data-mi-inline')) continue
    if (el.matches('i[data-lucide],span[data-lucide]')) {
      mountIcon(el, el.dataset.lucide, el.getAttribute('aria-label'))
      continue
    }
    const attrs = {}
    for (const key of ['tone', ...ATTRS[el.localName]]) {
      if (el.hasAttribute(key)) attrs[key] = el.getAttribute(key).replace(/^“([^”]+)”$|^‘([^’]+)’$/u, '$1$2')
    }
    // An initially empty mi-value can fill in after the expression engine mounts.
    const text = el.textContent || (el.querySelector('mi-value') ? '…' : '')
    const mark = spec(el.localName, attrs, text)
    if (mark) paint(el, mark, mark.kind === 'meter' && hasReading(mark.value, el.previousSibling?.data ?? '', el.nextSibling?.data ?? ''))
  }
}

/** Low specificity keeps authored frame styles in control. In chat only plugin-owned marks match. */
export function inlineMarkCss() {
  const hues = Object.entries(TONES).map(([tone, color]) =>
    `:where([data-mi-inline][data-mi-tone="${tone}"]){--mi-hue:${color}}`).join('\n')
  return `
:where([data-mi-inline]) {
  --mi-ink: var(--mi-text,var(--dsw-alias-label-primary,CanvasText));
  --mi-hue: var(--mi-ink);
  --mi-letter: color-mix(in srgb, var(--mi-hue) 53%, var(--mi-ink));
  --mi-wash: color-mix(in srgb, var(--mi-hue) 12%, transparent);
  box-sizing: border-box;
  margin-inline: .14em;
  vertical-align: baseline;
}
${hues}
:where([data-mi-inline=tag]) {
  display: inline;
  white-space: nowrap;
  font: inherit;
  font-size: .9em;
  font-weight: 500;
  line-height: 1;
  padding: .13em .44em;
  border-radius: .32em;
  color: var(--mi-letter);
  background: var(--mi-wash);
}
:where([data-mi-shape=pill]) { border-radius: 999px; padding-inline: .65em }
:where([data-mi-shape=box]) { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mi-hue) 38%, transparent) }
:where([data-mi-wrap]) { white-space: normal; overflow-wrap: anywhere; -webkit-box-decoration-break: clone; box-decoration-break: clone }
:where([data-mi-inline=mark]) {
  color: inherit;
  background: color-mix(in srgb, var(--mi-hue) 23%, transparent);
  padding: .04em .16em;
  margin-inline: .04em;
  border-radius: .2em;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}
:where([data-mi-inline=mark]:not([data-mi-tone])) { --mi-hue: #f9be20 }
:where([data-mi-inline=icon]) { margin-inline: 0 }
:where([data-mi-inline=icon][data-mi-tone] > svg) { color: var(--mi-letter) }
:where([data-mi-inline=icon] > svg) {
  width: 1em; height: 1em; display: inline-block; vertical-align: -.14em; margin-inline: .14em;
  fill: none; stroke: currentColor;
  stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round;
}
:where([data-mi-inline=icon] > svg[viewBox="0 0 24 24"]) { stroke-width: 2 }
:where(button [data-mi-inline=icon] > svg) { display:block; width:1.12em; height:1.12em; margin:0; pointer-events:none }
:where([data-mi-inline=number],[data-mi-inline=meter]) {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: var(--mi-letter);
}
:where([data-mi-inline=meter]) { white-space: nowrap; font-size: .92em }
:where([data-mi-inline=meter] > span) {
  display: inline-block;
  width: 3.2em;
  height: .45em;
  margin-inline-end: .44em;
  vertical-align: .08em;
  border-radius: 999px;
  background: linear-gradient(to right, var(--mi-hue) var(--mi-fill), var(--mi-wash) var(--mi-fill));
}
:where([data-mi-bar-only] > span) { margin-inline-end: 0 }
@media (prefers-reduced-motion:no-preference) {
  @keyframes mi-inline-in { from { opacity: .6 } }
  :where([data-mi-inline]) { animation: mi-inline-in .14s ease-out }
  :where([data-streaming=true] [data-mi-inline]) { animation: none }
}
@media (forced-colors:active) {
  :where([data-mi-inline=tag],[data-mi-inline=mark]) { outline: 1px solid currentColor }
}
`
}
