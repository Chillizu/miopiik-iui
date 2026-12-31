import { LUCIDE_NAMES, LUCIDE_ALIASES, LUCIDE_DATA } from './lucide-data.js'
let catalog, geometries
export function iconIndex(name) {
  if (typeof name !== 'string' || !/^[a-zA-Z0-9_-]{1,72}$/u.test(name)) return
  if (!catalog) {
    catalog = new Map()
    LUCIDE_NAMES.split(' ').forEach((key, i) => {
      catalog.set(key, i)
      catalog.set(key.replace(/(^|-)([a-z])/gu, (_, sep, c) => c.toUpperCase()), i)
      catalog.set(key.replaceAll('-', ''), i)
    })
    for (const pair of LUCIDE_ALIASES.split(' ')) {
      const [key, index] = pair.split(':')
      catalog.set(key, Number(index))
    }
  }
  const key = name.toLowerCase().replace(/^lucide-/u, '')
  return catalog.get(name) ?? catalog.get(key) ?? catalog.get(key.replace(/[-_]/gu, ''))
}

// Inflate once per client, never fetch or load scripts from a CDN.
async function readGeometries() {
  const bytes = Uint8Array.from(atob(LUCIDE_DATA), ch => ch.charCodeAt(0))
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).json()
}
export async function lucideSpec(name) {
  const index = iconIndex(name)
  if (index !== undefined) {
    const paths = await (geometries ??= readGeometries().catch(() => null))
    if (paths) return [24, paths[index]]
  }
}


// Also serialized into the opaque document. Never interpolate icon names as markup.
export function drawIcon(el, spec, label) {
  const doc = el.ownerDocument
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const [size, nodes] = spec
  svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size)
  svg.setAttribute('data-mi-glyph', '')
  for (const [tag, attrs] of nodes) {
    const child = doc.createElementNS(svg.namespaceURI, tag)
    for (const [key, value] of Object.entries(attrs)) child.setAttribute(key, value)
    svg.append(child)
  }
  if (label) {
    svg.setAttribute('role', 'img')
    svg.setAttribute('aria-label', label)
  } else svg.setAttribute('aria-hidden', 'true')
  el.dataset.miInline = 'icon'
  el.prepend(svg)
}
