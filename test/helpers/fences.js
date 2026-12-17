/** Extract fenced code blocks for tests without depending on runtime splitting. */
export function fencedBlocks(markdown) {
  const source = String(markdown)
  const pattern = /^[ \t]{0,3}```([A-Za-z0-9_-]+)[ \t]*\r?\n([\s\S]*?)^[ \t]{0,3}```[ \t]*\r?$/gmu
  return [...source.matchAll(pattern)].map((match) => {
    const text = match[0]
    const start = match.index ?? 0
    return {
      lang: match[1].toLowerCase(),
      raw: match[2].replace(/\r?\n$/u, ''),
      text,
      start,
      end: start + text.length,
    }
  })
}

export function iuiBlocks(markdown) {
  return fencedBlocks(markdown).filter((block) => block.lang === 'iui')
}
