export const TONES = {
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
export const ATTRS = {
  'mi-tag': ['shape'], mark: [], 'mi-number': [],
  'mi-icon': ['name', 'label', 'aria-label'], 'mi-meter': ['value'],
}

export function spec(name, attrs, text, supportsIcon) {
  const tone = Object.hasOwn(ALIASES, attrs.tone) ? ALIASES[attrs.tone] : attrs.tone
  if (tone !== undefined && !Object.hasOwn(TONES, tone)) return
  if (name === 'mi-icon') {
    const label = attrs.label ?? attrs['aria-label']
    if (!supportsIcon?.(attrs.name) || (label && label.length > 48)) return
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
export function parseLegacyMarks(source, supportsIcon) {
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
    const mark = spec(name, attrs, text, supportsIcon)
    if (mark) matches.push({ start: match.index, end: match.index + match[0].length, mark })
    if (matches.length === 80) break
  }
  return matches
}
